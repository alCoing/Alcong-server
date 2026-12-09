import { Injectable } from '@nestjs/common';
import { Drawing, DrawingKind, Prisma } from '@prisma/client';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { DEFAULT_PAGE_LIMIT } from '../../common/pagination/cursor-page';
import { Clock } from '../../common/time/clock';
import { PrismaService } from '../../prisma/prisma.service';
import { XpKind } from '../../config/xp';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeService } from '../realtime/realtime.service';
import { StorageUrls } from '../storage/storage-urls.service';
import { UploadsService } from '../storage/uploads.service';
import { isPartnerEntryVisible } from '../topics/topic-rules';
import { XpService } from '../xp/xp.service';
import {
  CreateDrawingDto,
  DrawingDto,
  DrawingPageDto,
  ListDrawingsQueryDto,
} from './dto/drawing.dto';

type Tx = Prisma.TransactionClient;

export interface NewDrawing {
  kind: DrawingKind;
  imageKey: string;
  monoKey?: string;
  strokesKey?: string;
  width?: number;
  height?: number;
}

/** 목록·상세로 볼 수 있는 종류. TOPIC 은 주제 화면에서만 (동시 공개 규칙) */
const BROWSABLE_KINDS: DrawingKind[] = [DrawingKind.FREE, DrawingKind.LOCKSCREEN];

@Injectable()
export class DrawingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly uploads: UploadsService,
    private readonly urls: StorageUrls,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
    private readonly xp: XpService,
  ) {}

  /** 그림 탭에서 보내기: 저장 → 상대에게 drawing:received + 푸시 */
  async send(couple: CoupleContext, dto: CreateDrawingDto): Promise<DrawingDto> {
    const drawing = await this.prisma.$transaction((tx) => this.create(couple, dto, tx));
    const view = await this.toDto(drawing);
    await this.deliver(couple, drawing, view);
    return view;
  }

  /** 업로드 키를 검증해 그림 행을 만든다. 다른 모듈(주제·캔버스)도 사용 */
  async create(couple: CoupleContext, input: NewDrawing, tx: Tx): Promise<Drawing> {
    const scope = { userId: couple.userId, coupleId: couple.coupleId };
    await this.uploads.claim(input.imageKey, { ...scope, purpose: 'DRAWING' }, tx);
    if (input.monoKey) {
      await this.uploads.claim(input.monoKey, { ...scope, purpose: 'DRAWING_MONO' }, tx);
    }
    if (input.strokesKey) {
      await this.uploads.claim(input.strokesKey, { ...scope, purpose: 'STROKES' }, tx);
    }
    return tx.drawing.create({
      data: {
        coupleId: couple.coupleId,
        authorId: couple.userId,
        kind: input.kind,
        imageKey: input.imageKey,
        monoKey: input.monoKey,
        strokesKey: input.strokesKey,
        width: input.width,
        height: input.height,
        createdAt: this.clock.now(),
      },
    });
  }

  /** 상대에게 이벤트 + 푸시(위젯 갱신 트리거) + 경험치 +10 */
  async deliver(couple: CoupleContext, drawing: Drawing, view?: DrawingDto): Promise<void> {
    const payload = view ?? (await this.toDto(drawing));
    this.realtime.emitToUser(couple.partnerId, 'drawing:received', payload);
    await this.notifications.notify({
      recipientId: couple.partnerId,
      type:
        drawing.kind === DrawingKind.LOCKSCREEN
          ? NotificationType.LOCKSCREEN_RECEIVED
          : NotificationType.DRAWING_RECEIVED,
      coupleId: couple.coupleId,
      data: { drawingId: drawing.id, kind: drawing.kind },
      deeplink: `alcong://drawings/${drawing.id}`,
    });
    await this.xp.grant({
      coupleId: couple.coupleId,
      kind: XpKind.DRAWING_SENT,
      refId: drawing.id,
      userId: couple.userId,
    });
  }

  async list(couple: CoupleContext, query: ListDrawingsQueryDto): Promise<DrawingPageDto> {
    const limit = query.limit ?? DEFAULT_PAGE_LIMIT;
    const authorId =
      query.from === 'me' ? couple.userId : query.from === 'partner' ? couple.partnerId : undefined;
    const rows = await this.prisma.drawing.findMany({
      where: {
        coupleId: couple.coupleId,
        kind: query.kind ? query.kind : { in: BROWSABLE_KINDS },
        authorId,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: await Promise.all(page.map((d) => this.toDto(d))),
      nextCursor: hasMore ? page[page.length - 1].id : null,
    };
  }

  async get(couple: CoupleContext, id: string): Promise<DrawingDto> {
    const drawing = await this.prisma.drawing.findFirst({
      where: { id, coupleId: couple.coupleId },
    });
    if (!drawing || !(await this.canView(couple, drawing))) {
      throw new AppException(ErrorCode.DRAWING_NOT_FOUND);
    }
    return this.toDto(drawing);
  }

  /**
   * 채팅으로 공유할 수 있는 그림. TOPIC 은 동시 공개 규칙 때문에 제외(공개 전 내 그림이 채팅으로 새지 않게).
   * 다른 커플이거나 없으면 DRAWING_NOT_FOUND
   */
  async findShareable(couple: CoupleContext, id: string): Promise<Drawing> {
    const drawing = await this.prisma.drawing.findFirst({
      where: { id, coupleId: couple.coupleId, kind: { not: DrawingKind.TOPIC } },
    });
    if (!drawing) throw new AppException(ErrorCode.DRAWING_NOT_FOUND);
    return drawing;
  }

  /** 상대의 TOPIC 그림은 동시 공개 규칙을 통과해야만 보인다 */
  private async canView(couple: CoupleContext, drawing: Drawing): Promise<boolean> {
    if (drawing.kind !== DrawingKind.TOPIC || drawing.authorId === couple.userId) return true;
    if (!drawing.topicEntryId) return false;
    const entry = await this.prisma.topicEntry.findUnique({
      where: { id: drawing.topicEntryId },
      include: { coupleTopic: true },
    });
    return !!entry && isPartnerEntryVisible(entry.coupleTopic, this.clock.now());
  }

  /** 상대가 보낸 최신 그림 (홈·위젯) */
  async latestFromPartner(couple: CoupleContext, kind: DrawingKind): Promise<DrawingDto | null> {
    const drawing = await this.prisma.drawing.findFirst({
      where: { coupleId: couple.coupleId, authorId: couple.partnerId, kind },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return drawing ? this.toDto(drawing) : null;
  }

  async toDto(drawing: Drawing): Promise<DrawingDto> {
    const [imageUrl, monoUrl, strokesUrl] = await Promise.all([
      this.urls.get(drawing.imageKey),
      this.urls.get(drawing.monoKey),
      this.urls.get(drawing.strokesKey),
    ]);
    return {
      id: drawing.id,
      kind: drawing.kind,
      authorId: drawing.authorId,
      imageUrl: imageUrl ?? '',
      monoUrl,
      strokesUrl,
      width: drawing.width,
      height: drawing.height,
      createdAt: drawing.createdAt,
    };
  }
}
