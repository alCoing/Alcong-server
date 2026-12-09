import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { Clock } from '../../common/time/clock';
import { CANVAS_CONFIG } from '../../config/canvas';
import { PrismaService } from '../../prisma/prisma.service';
import type { AppSocket } from '../realtime/realtime.gateway';
import { canvasRoom, coupleIdOfCanvasRoom, RealtimeService } from '../realtime/realtime.service';
import { requireSocketCouple } from '../realtime/socket-couple';
import { SocketRateLimiter } from '../realtime/socket-rate-limiter';
import { validatePayload, WsAck, wsAck } from '../realtime/ws-ack';
import { CanvasService } from './canvas.service';
import {
  CanvasCursorPayload,
  CanvasPointsPayload,
  CanvasStrokePayload,
  CanvasUndoPayload,
} from './dto/canvas.dto';

/** 같이 그리기 소켓 이벤트. 방 couple:{coupleId}:canvas 에 canvas:join 으로 입장 */
@WebSocketGateway({ namespace: '/rt' })
export class CanvasGateway {
  private readonly limiter = new SocketRateLimiter();

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly canvas: CanvasService,
    private readonly realtime: RealtimeService,
  ) {}

  /** ack { ok, sessionId }, 이 소켓에 canvas:snapshot { sessionId, strokes } */
  @SubscribeMessage('canvas:join')
  join(@ConnectedSocket() socket: AppSocket): Promise<WsAck & { sessionId?: string }> {
    return wsAck(async () => {
      const couple = await this.couple(socket);
      await socket.join(canvasRoom(couple.coupleId));
      const snapshot = await this.canvas.join(couple, socket.id);
      this.realtime.emitToSocket(socket.id, 'canvas:snapshot', snapshot);
      return { sessionId: snapshot.sessionId };
    });
  }

  @SubscribeMessage('canvas:leave')
  leave(@ConnectedSocket() socket: AppSocket): Promise<WsAck> {
    return wsAck(async () => {
      const couple = await this.couple(socket);
      await socket.leave(canvasRoom(couple.coupleId));
      await this.canvas.leave(couple, socket.id);
    });
  }

  /** 중계만, 저장 안 함 */
  @SubscribeMessage('canvas:points')
  points(@ConnectedSocket() socket: AppSocket, @MessageBody() body: unknown): Promise<WsAck> {
    return wsAck(async () => {
      const coupleId = this.joinedCanvas(socket);
      this.limit(socket, 'points');
      const payload = await validatePayload(CanvasPointsPayload, body);
      this.canvas.relayPoints(coupleId, socket.data.user.userId, payload);
    });
  }

  @SubscribeMessage('canvas:stroke_end')
  strokeEnd(@ConnectedSocket() socket: AppSocket, @MessageBody() body: unknown): Promise<WsAck> {
    return wsAck(async () => {
      const couple = await this.joined(socket);
      const payload = await validatePayload(CanvasStrokePayload, body);
      await this.canvas.endStroke(couple, socket.id, payload);
    });
  }

  @SubscribeMessage('canvas:undo')
  undo(@ConnectedSocket() socket: AppSocket, @MessageBody() body: unknown): Promise<WsAck> {
    return wsAck(async () => {
      const couple = await this.joined(socket);
      const { strokeId } = await validatePayload(CanvasUndoPayload, body);
      await this.canvas.undo(couple, socket.id, strokeId);
    });
  }

  @SubscribeMessage('canvas:clear')
  clear(@ConnectedSocket() socket: AppSocket): Promise<WsAck> {
    return wsAck(async () => {
      const couple = await this.joined(socket);
      await this.canvas.clear(couple, socket.id);
    });
  }

  /** 중계만, 저장 안 함, 레이트 리밋 */
  @SubscribeMessage('canvas:cursor')
  cursor(@ConnectedSocket() socket: AppSocket, @MessageBody() body: unknown): Promise<WsAck> {
    return wsAck(async () => {
      const coupleId = this.joinedCanvas(socket);
      const { x, y } = await validatePayload(CanvasCursorPayload, body);
      this.limit(socket, 'cursor');
      this.canvas.relayCursor(coupleId, socket.data.user.userId, x, y);
    });
  }

  private couple(socket: AppSocket): Promise<CoupleContext> {
    return requireSocketCouple(this.prisma, socket.data.user.userId);
  }

  /** 캔버스 방에 들어온 소켓만 그릴 수 있다 */
  private async joined(socket: AppSocket): Promise<CoupleContext> {
    const couple = await this.couple(socket);
    if (!socket.rooms.has(canvasRoom(couple.coupleId))) {
      throw new AppException(ErrorCode.CANVAS_NOT_JOINED);
    }
    return couple;
  }

  /**
   * 중계만 하는 고빈도 이벤트(points, cursor)용: DB 대신 소켓이 들어 있는 캔버스 방으로 커플을 판정한다.
   * 커플 연결이 해제되면 서버가 캔버스 방에서 내보내므로 방 소속이 곧 현재 커플이다.
   */
  private joinedCanvas(socket: AppSocket): string {
    for (const room of socket.rooms) {
      const coupleId = coupleIdOfCanvasRoom(room);
      if (coupleId) return coupleId;
    }
    throw new AppException(ErrorCode.CANVAS_NOT_JOINED);
  }

  private limit(socket: AppSocket, event: keyof typeof CANVAS_CONFIG.rateLimitPerSecond): void {
    this.limiter.hit(
      socket,
      event,
      CANVAS_CONFIG.rateLimitPerSecond[event],
      this.clock.now().getTime(),
    );
  }
}
