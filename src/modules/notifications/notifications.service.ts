import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationType, PREF_BY_TYPE, TEMPLATES, TemplateParams } from './notification-types';
import { PushProvider } from './push-provider';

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
 * 알림 발송 창구. 받는 사람의 설정 토글을 확인하고,
 * 문구의 상대 이름은 받는 사람이 정한 애칭으로 치환한다.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushProvider,
  ) {}

  async notify(input: NotifyInput): Promise<void> {
    try {
      await this.send(input);
    } catch (e) {
      // 알림 실패가 원래 요청을 실패시키지 않게 한다
      this.logger.error(`notify failed type=${input.type}: ${(e as Error).message}`);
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
