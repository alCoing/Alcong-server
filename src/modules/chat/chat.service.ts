import { Injectable } from '@nestjs/common';
import { Drawing, Message, MessageType, Prisma } from '@prisma/client';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { DEFAULT_PAGE_LIMIT } from '../../common/pagination/cursor-page';
import { RateLimiter } from '../../common/rate-limit/rate-limiter.service';
import { Clock } from '../../common/time/clock';
import { XpKind } from '../../config/xp';
import { PrismaService } from '../../prisma/prisma.service';
import { DrawingsService } from '../drawings/drawings.service';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { PresenceService } from '../realtime/presence.service';
import { RealtimeService } from '../realtime/realtime.service';
import { StorageUrls } from '../storage/storage-urls.service';
import { UploadsService } from '../storage/uploads.service';
import { XpService } from '../xp/xp.service';
import { chatPreview } from './chat-preview';
import {
  LatestChatDto,
  ListMessagesQueryDto,
  MessageDto,
  MessagePageDto,
  ReadStateDto,
  SendMessageDto,
} from './dto/chat.dto';

/** 메시지 종류별 필수 필드. 다른 종류의 필드는 같이 보낼 수 없다 */
const FIELD_BY_TYPE = {
  TEXT: 'text',
  PHOTO: 'photoKey',
  DRAWING: 'drawingId',
  STICKER: 'sticker',
} as const satisfies Record<MessageType, keyof SendMessageDto>;

/**
 * 커플 채팅. 소켓 chat:send 와 REST 가 같은 로직을 쓴다.
 * 멱등: (senderId, clientMessageId) 유니크 — 이미 있으면 저장·이벤트·푸시·경험치 없이 기존 메시지를 돌려준다.
 */
@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly uploads: UploadsService,
    private readonly urls: StorageUrls,
    private readonly drawings: DrawingsService,
    private readonly realtime: RealtimeService,
    private readonly presence: PresenceService,
    private readonly notifications: NotificationsService,
    private readonly xp: XpService,
    private readonly limiter: RateLimiter,
  ) {}

  async send(couple: CoupleContext, dto: SendMessageDto): Promise<MessageDto> {
    // REST·소켓 합산, 사용자 기준
    await this.limiter.consume('chatSend', couple.userId);
    const existing = await this.findSent(couple.userId, dto.clientMessageId);
    if (existing) return this.toDto(existing);

    assertFieldsMatchType(dto);
    const drawing = dto.drawingId ? await this.drawings.findShareable(couple, dto.drawingId) : null;

    let message: Message;
    try {
      message = await this.prisma.$transaction(async (tx) => {
        if (dto.photoKey) {
          await this.uploads.claim(
            dto.photoKey,
            { userId: couple.userId, coupleId: couple.coupleId, purpose: 'PHOTO' },
            tx,
          );
        }
        return tx.message.create({
          data: {
            coupleId: couple.coupleId,
            senderId: couple.userId,
            clientMessageId: dto.clientMessageId,
            type: dto.type,
            text: dto.text,
            photoKey: dto.photoKey,
            drawingId: drawing?.id,
            sticker: dto.sticker,
            createdAt: this.clock.now(),
          },
        });
      });
    } catch (e) {
      // 같은 clientMessageId 가 동시에 들어오면 먼저 저장된 것을 돌려준다
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const saved = await this.findSent(couple.userId, dto.clientMessageId);
        if (saved) return this.toDto(saved);
      }
      throw e;
    }

    const view = await this.toDto(message, drawing);
    await this.deliver(couple, message, view);
    return view;
  }

  async list(couple: CoupleContext, query: ListMessagesQueryDto): Promise<MessagePageDto> {
    const limit = query.limit ?? DEFAULT_PAGE_LIMIT;
    let before: number | undefined;
    if (query.cursor) {
      before = (await this.findInCouple(couple, query.cursor)).seq;
    }
    const [rows, members] = await Promise.all([
      this.prisma.message.findMany({
        where: { coupleId: couple.coupleId, ...(before ? { seq: { lt: before } } : {}) },
        orderBy: { seq: 'desc' },
        take: limit + 1,
      }),
      this.prisma.coupleMember.findMany({
        where: { coupleId: couple.coupleId },
        select: { userId: true, lastReadMessageId: true },
      }),
    ]);
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const drawings = await this.loadDrawings(page);
    const lastRead = (userId: string) =>
      members.find((m) => m.userId === userId)?.lastReadMessageId ?? null;
    return {
      items: await Promise.all(
        page.map((m) => this.toDto(m, m.drawingId ? drawings.get(m.drawingId) : null)),
      ),
      nextCursor: hasMore ? page[page.length - 1].id : null,
      myLastReadMessageId: lastRead(couple.userId),
      partnerLastReadMessageId: lastRead(couple.partnerId),
    };
  }

  /** 읽음 위치는 앞으로만 움직인다(원자적 조건부 갱신). 움직였으면 커플에게 chat:read */
  /** 홈 "○○와 채팅": 마지막 메시지 미리보기 + 안 읽은 수 */
  async latest(couple: CoupleContext): Promise<LatestChatDto | null> {
    const [last, member] = await Promise.all([
      this.prisma.message.findFirst({
        where: { coupleId: couple.coupleId },
        orderBy: { seq: 'desc' },
      }),
      this.prisma.coupleMember.findUniqueOrThrow({
        where: { coupleId_userId: { coupleId: couple.coupleId, userId: couple.userId } },
        select: { lastReadMessageId: true },
      }),
    ]);
    if (!last) return null;
    const readSeq = member.lastReadMessageId
      ? ((
          await this.prisma.message.findUnique({
            where: { id: member.lastReadMessageId },
            select: { seq: true },
          })
        )?.seq ?? 0)
      : 0;
    const unreadCount = await this.prisma.message.count({
      where: { coupleId: couple.coupleId, senderId: couple.partnerId, seq: { gt: readSeq } },
    });
    return {
      messageId: last.id,
      senderId: last.senderId,
      type: last.type,
      preview: chatPreview(last),
      createdAt: last.createdAt,
      unreadCount,
    };
  }

  async markRead(couple: CoupleContext, messageId: string): Promise<ReadStateDto> {
    const message = await this.findInCouple(couple, messageId);
    const moved = await this.prisma.$executeRaw`
      UPDATE "CoupleMember" AS cm
      SET "lastReadMessageId" = ${message.id}
      WHERE cm."coupleId" = ${couple.coupleId}
        AND cm."userId" = ${couple.userId}
        AND (
          cm."lastReadMessageId" IS NULL
          OR (SELECT m.seq FROM "Message" m WHERE m.id = cm."lastReadMessageId") < ${message.seq}
        )`;
    if (moved > 0) {
      await this.notifications.markTypeRead(
        couple.userId,
        NotificationType.CHAT_MESSAGE,
        message.createdAt,
      );
      this.realtime.emitToCouple(couple.coupleId, 'chat:read', {
        userId: couple.userId,
        lastReadMessageId: message.id,
      });
      return { lastReadMessageId: message.id };
    }
    const member = await this.prisma.coupleMember.findUniqueOrThrow({
      where: { coupleId_userId: { coupleId: couple.coupleId, userId: couple.userId } },
      select: { lastReadMessageId: true },
    });
    return { lastReadMessageId: member.lastReadMessageId ?? message.id };
  }

  /** 입력 중 표시는 상대에게만 중계 */
  typing(couple: CoupleContext): void {
    this.realtime.emitToCouple(
      couple.coupleId,
      'chat:typing',
      { userId: couple.userId },
      couple.userId,
    );
  }

  /** 둘 다에게 chat:message, 상대가 앱 밖이면 푸시, 경험치(하루 5회) */
  private async deliver(couple: CoupleContext, message: Message, view: MessageDto): Promise<void> {
    this.realtime.emitToCouple(couple.coupleId, 'chat:message', view);
    const partner = await this.presence.state(couple.partnerId);
    if (!partner.online) {
      await this.notifications.notify({
        recipientId: couple.partnerId,
        type: NotificationType.CHAT_MESSAGE,
        coupleId: couple.coupleId,
        params: { preview: chatPreview(message) },
        data: { messageId: message.id },
      });
    }
    await this.xp.grant({
      coupleId: couple.coupleId,
      kind: XpKind.CHAT,
      refId: message.id,
      userId: couple.userId,
    });
  }

  private findSent(senderId: string, clientMessageId: string): Promise<Message | null> {
    return this.prisma.message.findUnique({
      where: { senderId_clientMessageId: { senderId, clientMessageId } },
    });
  }

  private async findInCouple(couple: CoupleContext, id: string): Promise<Message> {
    const message = await this.prisma.message.findFirst({
      where: { id, coupleId: couple.coupleId },
    });
    if (!message) throw new AppException(ErrorCode.MESSAGE_NOT_FOUND);
    return message;
  }

  private async loadDrawings(messages: Message[]): Promise<Map<string, Drawing>> {
    const ids = messages.flatMap((m) => (m.drawingId ? [m.drawingId] : []));
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.drawing.findMany({ where: { id: { in: ids } } });
    return new Map(rows.map((d) => [d.id, d]));
  }

  private async toDto(message: Message, drawing?: Drawing | null): Promise<MessageDto> {
    const linked =
      drawing === undefined && message.drawingId
        ? await this.prisma.drawing.findUnique({ where: { id: message.drawingId } })
        : (drawing ?? null);
    return {
      id: message.id,
      clientMessageId: message.clientMessageId,
      senderId: message.senderId,
      type: message.type,
      text: message.text,
      photoUrl: await this.urls.get(message.photoKey),
      drawing: linked ? await this.drawings.toDto(linked) : null,
      sticker: message.sticker,
      createdAt: message.createdAt,
    };
  }
}

function assertFieldsMatchType(dto: SendMessageDto): void {
  const required = FIELD_BY_TYPE[dto.type];
  const extra = Object.values(FIELD_BY_TYPE).filter(
    (field) => field !== required && dto[field] !== undefined,
  );
  if (dto[required] === undefined || extra.length > 0) {
    throw new AppException(ErrorCode.VALIDATION_FAILED, {
      errors: [`${dto.type} message requires only ${required}`],
    });
  }
}
