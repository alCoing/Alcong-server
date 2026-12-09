import { Injectable } from '@nestjs/common';
import { CanvasSession, CanvasStroke, DrawingKind, Prisma } from '@prisma/client';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { Clock } from '../../common/time/clock';
import { PrismaService } from '../../prisma/prisma.service';
import { DrawingDto } from '../drawings/dto/drawing.dto';
import { DrawingsService } from '../drawings/drawings.service';
import { PresenceService } from '../realtime/presence.service';
import { RealtimeService } from '../realtime/realtime.service';
import {
  CanvasPointsPayload,
  CanvasSessionDto,
  CanvasStrokePayload,
  Point,
  SendCanvasDto,
  StrokeDto,
} from './dto/canvas.dto';

interface StrokeData {
  color: string;
  width: number;
  points: Point[];
}

/**
 * 같이 그리기. 커플당 진행 중 세션 1개(부분 유니크 인덱스).
 * 좌표 묶음(canvas:points)·커서는 중계만, 완성 스트로크(canvas:stroke_end)는 저장해 늦게 들어온 사람에게 스냅샷.
 */
@Injectable()
export class CanvasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly drawings: DrawingsService,
    private readonly realtime: RealtimeService,
    private readonly presence: PresenceService,
  ) {}

  /** 진행 중 세션을 가져오거나 만든다 (동시 요청도 하나) */
  async getOrCreate(couple: CoupleContext): Promise<CanvasSession> {
    const active = await this.findActive(couple);
    if (active) return active;
    try {
      return await this.prisma.canvasSession.create({
        data: { coupleId: couple.coupleId, createdAt: this.clock.now() },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const created = await this.findActive(couple);
        if (created) return created;
      }
      throw e;
    }
  }

  async view(couple: CoupleContext): Promise<CanvasSessionDto> {
    const session = await this.getOrCreate(couple);
    return {
      id: session.id,
      createdAt: session.createdAt,
      strokes: await this.strokes(session.id),
    };
  }

  /** 입장한 소켓에 보낼 스냅샷 */
  async join(
    couple: CoupleContext,
    socketId: string,
  ): Promise<{ sessionId: string; strokes: StrokeDto[] }> {
    const session = await this.getOrCreate(couple);
    await this.presence.setCanvas(couple, socketId, true);
    return { sessionId: session.id, strokes: await this.strokes(session.id) };
  }

  async leave(couple: CoupleContext, socketId: string): Promise<void> {
    await this.presence.setCanvas(couple, socketId, false);
  }

  /** 좌표 묶음 중계(저장 안 함). 상대에게만 */
  relayPoints(couple: CoupleContext, payload: CanvasPointsPayload): void {
    this.realtime.emitToCanvas(
      couple.coupleId,
      'canvas:points',
      { ...payload, userId: couple.userId },
      { userId: couple.userId },
    );
  }

  /** 상대 펜 위치 중계(저장 안 함). 상대에게만 */
  relayCursor(couple: CoupleContext, x: number, y: number): void {
    this.realtime.emitToCanvas(
      couple.coupleId,
      'canvas:cursor',
      { userId: couple.userId, x, y },
      { userId: couple.userId },
    );
  }

  /** 완성 스트로크 저장 후 다른 참가자에게. 같은 스트로크 ID 재전송은 무시 */
  async endStroke(
    couple: CoupleContext,
    socketId: string,
    payload: CanvasStrokePayload,
  ): Promise<void> {
    const session = await this.requireActive(couple);
    const data: StrokeData = { color: payload.color, width: payload.width, points: payload.points };
    let stroke: CanvasStroke;
    try {
      stroke = await this.prisma.canvasStroke.create({
        data: {
          id: payload.strokeId,
          sessionId: session.id,
          authorId: couple.userId,
          data: data as unknown as Prisma.InputJsonValue,
          createdAt: this.clock.now(),
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const existing = await this.prisma.canvasStroke.findUnique({
          where: { id: payload.strokeId },
        });
        if (existing && existing.sessionId === session.id && existing.authorId === couple.userId)
          return;
        throw new AppException(ErrorCode.CONFLICT, { strokeId: payload.strokeId });
      }
      throw e;
    }
    this.realtime.emitToCanvas(couple.coupleId, 'canvas:stroke_end', toStrokeDto(stroke), {
      socketId,
    });
  }

  /** 내 스트로크만 실행 취소 */
  async undo(couple: CoupleContext, socketId: string, strokeId: string): Promise<void> {
    const session = await this.requireActive(couple);
    const { count } = await this.prisma.canvasStroke.updateMany({
      where: { id: strokeId, sessionId: session.id, authorId: couple.userId, undone: false },
      data: { undone: true },
    });
    if (count === 0) throw new AppException(ErrorCode.STROKE_NOT_FOUND);
    this.realtime.emitToCanvas(
      couple.coupleId,
      'canvas:undo',
      { strokeId, userId: couple.userId },
      { socketId },
    );
  }

  /** 전체 지우기: 둘 다의 스트로크 */
  async clear(couple: CoupleContext, socketId: string): Promise<void> {
    const session = await this.requireActive(couple);
    await this.prisma.canvasStroke.updateMany({
      where: { sessionId: session.id, undone: false },
      data: { undone: true },
    });
    this.realtime.emitToCanvas(
      couple.coupleId,
      'canvas:clear',
      { userId: couple.userId },
      { socketId },
    );
  }

  /**
   * 결과 PNG 를 FREE 그림으로 저장하고 세션을 끝낸다(상대 홈/위젯, 경험치 +10).
   * 세션 종료는 조건부 UPDATE 라 둘이 동시에 보내도 한 번만.
   */
  async send(couple: CoupleContext, dto: SendCanvasDto): Promise<DrawingDto> {
    const { session, drawing } = await this.prisma.$transaction(async (tx) => {
      const active = await tx.canvasSession.findFirst({
        where: { coupleId: couple.coupleId, active: true },
      });
      const ended = active
        ? await tx.canvasSession.updateMany({
            where: { id: active.id, active: true },
            data: { active: false, endedAt: this.clock.now() },
          })
        : { count: 0 };
      if (!active || ended.count === 0) throw new AppException(ErrorCode.CANVAS_SESSION_NOT_FOUND);

      const created = await this.drawings.create(
        couple,
        {
          kind: DrawingKind.FREE,
          imageKey: dto.imageKey,
          strokesKey: dto.strokesKey,
          width: dto.width,
          height: dto.height,
        },
        tx,
      );
      await tx.canvasSession.update({ where: { id: active.id }, data: { drawingId: created.id } });
      return { session: active, drawing: created };
    });

    const view = await this.drawings.toDto(drawing);
    this.realtime.emitToCanvas(couple.coupleId, 'canvas:ended', {
      sessionId: session.id,
      drawingId: drawing.id,
    });
    this.realtime.closeCanvas(couple.coupleId);
    await this.presence.endCanvas(couple);
    await this.drawings.deliver(couple, drawing, view);
    return view;
  }

  private findActive(couple: CoupleContext): Promise<CanvasSession | null> {
    return this.prisma.canvasSession.findFirst({
      where: { coupleId: couple.coupleId, active: true },
    });
  }

  private async requireActive(couple: CoupleContext): Promise<CanvasSession> {
    const session = await this.findActive(couple);
    if (!session) throw new AppException(ErrorCode.CANVAS_NOT_JOINED);
    return session;
  }

  private async strokes(sessionId: string): Promise<StrokeDto[]> {
    const rows = await this.prisma.canvasStroke.findMany({
      where: { sessionId, undone: false },
      orderBy: { seq: 'asc' },
    });
    return rows.map(toStrokeDto);
  }
}

function toStrokeDto(stroke: CanvasStroke): StrokeDto {
  const data = stroke.data as unknown as StrokeData;
  return {
    id: stroke.id,
    authorId: stroke.authorId,
    color: data.color,
    width: data.width,
    points: data.points,
  };
}
