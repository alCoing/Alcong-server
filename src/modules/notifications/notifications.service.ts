import { Injectable, Logger } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { Clock } from '../../common/time/clock';
import { DEFAULT_PAGE_LIMIT } from '../../common/pagination/cursor-page';
import { PrismaService } from '../../prisma/prisma.service';
import {
  NotificationPageDto,
  ListNotificationsQueryDto,
  NotificationItemDto,
} from './dto/notification.dto';
import {
  NotificationType,
  PREF_BY_TYPE,
  PUSH_ONLY_TYPES,
  TEMPLATES,
  TemplateParams,
} from './notification-types';
import { PushProvider } from './push-provider';
import { describeError } from '../../common/logging/describe-error';

export interface NotifyInput {
  recipientId: string;
  type: NotificationType;
  /** 상대 애칭 치환용. 없으면 상대 이름 없이 문구 생성 */
  coupleId?: string;
  params?: Omit<TemplateParams, 'partner'>;
  /** 앱으로 전달할 추가 데이터 (예: drawingId) */
  data?: Record<string, string>;
  /** 기본 딥링크 대신 사용 */
  deeplink?: string;
}

/**
 * 알림 발송 창구. 앱 내 알림 목록에 남기고(PUSH_ONLY_TYPES 제외),
 * 받는 사람의 설정 토글이 켜져 있으면 푸시. 문구의 상대 이름은 받는 사람이 정한 애칭으로 치환한다.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushProvider,
    private readonly clock: Clock,
  ) {}

  async notify(input: NotifyInput): Promise<void> {
    try {
      await this.send(input);
    } catch (e) {
      // 알림 실패가 원래 요청을 실패시키지 않게 한다
      this.logger.error(`notify failed type=${input.type}: ${describeError(e)}`);
    }
  }

  private async send(input: NotifyInput): Promise<void> {
    const recipient = await this.prisma.user.findUnique({
      where: { id: input.recipientId },
      include: { notificationPref: true },
    });
    if (!recipient) return;

    const template = TEMPLATES[input.type];
    const partner = await this.partnerName(input.recipientId, input.coupleId);
    const params: TemplateParams = { ...input.params, partner };
    const deeplink = input.deeplink ?? template.deeplink;
    const message = {
      title: template.title(params),
      body: template.body(params),
      data: { type: input.type, deeplink, ...input.data },
    };

    if (!PUSH_ONLY_TYPES.has(input.type)) {
      await this.prisma.notification.create({
        data: {
          userId: input.recipientId,
          type: input.type,
          title: message.title,
          body: message.body,
          deeplink,
          createdAt: this.clock.now(),
        },
      });
    }

    // 설정 토글은 푸시에만 적용
    const prefKey = PREF_BY_TYPE[input.type];
    const enabled = recipient.notificationPref?.[prefKey] ?? true;
    if (!enabled) return;

    const devices = await this.prisma.device.findMany({
      where: { userId: input.recipientId, active: true, pushToken: { not: null } },
      select: { pushToken: true },
    });
    const tokens = devices.flatMap((d) => (d.pushToken ? [d.pushToken] : []));
    if (tokens.length === 0) return;

    const { invalidTokens } = await this.push.send(tokens, message);
    if (invalidTokens.length > 0) {
      await this.prisma.device.updateMany({
        where: { pushToken: { in: invalidTokens } },
        data: { pushToken: null },
      });
    }
  }

  /** 최신순 알림 목록 */
  async list(userId: string, query: ListNotificationsQueryDto): Promise<NotificationPageDto> {
    const limit = query.limit ?? DEFAULT_PAGE_LIMIT;
    const cursor = query.cursor
      ? await this.prisma.notification.findFirst({ where: { id: query.cursor, userId } })
      : null;
    if (query.cursor && !cursor)
      throw new AppException(ErrorCode.VALIDATION_FAILED, { cursor: 'invalid' });
    const [rows, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor.id }, skip: 1 } : {}),
      }),
      this.unreadCount(userId),
    ]);
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: page.map((n): NotificationItemDto => ({
        id: n.id,
        type: n.type as NotificationType,
        title: n.title,
        body: n.body,
        deeplink: n.deeplink,
        read: n.readAt !== null,
        createdAt: n.createdAt,
      })),
      nextCursor: hasMore ? page[page.length - 1].id : null,
      unreadCount,
    };
  }

  /** ids 가 없으면 전체 읽음. 내 알림이 아닌 id 는 무시 */
  async markRead(userId: string, ids?: string[]): Promise<number> {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
      data: { readAt: this.clock.now() },
    });
    return this.unreadCount(userId);
  }

  /** 한 종류의 알림을 until 시각까지 읽음 처리 (채팅을 읽으면 채팅 알림도 읽음) */
  async markTypeRead(userId: string, type: NotificationType, until: Date): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId, type, readAt: null, createdAt: { lte: until } },
      data: { readAt: this.clock.now() },
    });
  }

  private unreadCount(userId: string): Promise<number> {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }

  private async partnerName(recipientId: string, coupleId?: string): Promise<string> {
    if (!coupleId) return '';
    const members = await this.prisma.coupleMember.findMany({
      where: { coupleId },
      include: { user: { select: { name: true } } },
    });
    const me = members.find((m) => m.userId === recipientId);
    const partner = members.find((m) => m.userId !== recipientId);
    return me?.nicknameForPartner || partner?.user.name || '상대';
  }
}
