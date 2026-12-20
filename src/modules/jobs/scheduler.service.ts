import { Injectable, Logger } from '@nestjs/common';
import { Clock } from '../../common/time/clock';
import { dbToLocalDate, localTimeToInstant, toLocalDate } from '../../common/time/local-date';
import { COUPLE_CONFIG } from '../../config/couple';
import { PrismaService } from '../../prisma/prisma.service';
import { anniversaryOn } from '../couples/anniversary';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { NotifyOnceService } from '../notifications/notify-once.service';
import { describeError } from '../../common/logging/describe-error';

const MINUTE_MS = 60_000;

/**
 * 예약 작업 본체. BullMQ 가 1분마다 tick 을 부른다.
 * 모든 판정은 커플 시간대 기준이고, 발송은 NotifyOnce 로 멱등하다.
 */
@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly notifications: NotificationsService,
    private readonly once: NotifyOnceService,
  ) {}

  async tick(): Promise<void> {
    const couples = await this.prisma.couple.findMany({
      where: { status: 'ACTIVE', startedAt: { not: null } },
      select: {
        id: true,
        timezone: true,
        startedAt: true,
        members: { where: { active: true }, select: { userId: true } },
      },
    });
    for (const couple of couples) {
      try {
        await this.notifyAnniversary(couple);
      } catch (e) {
        this.logger.error(`tick failed couple=${couple.id}: ${describeError(e)}`);
      }
    }
  }

  /** 기념일 당일 알림 시각(커플 시간대)에 둘 다에게 1회 */
  private async notifyAnniversary(couple: {
    id: string;
    timezone: string;
    startedAt: Date | null;
    members: { userId: string }[];
  }): Promise<void> {
    if (!couple.startedAt) return;
    const now = this.clock.now();
    const today = toLocalDate(now, couple.timezone);
    const anniversary = anniversaryOn(dbToLocalDate(couple.startedAt), today);
    if (!anniversary) return;
    const { alarmTime, alarmWindowMinutes } = COUPLE_CONFIG.anniversary;
    const alarmAt = localTimeToInstant(today, alarmTime, couple.timezone);
    const inWindow =
      now >= alarmAt && now.getTime() < alarmAt.getTime() + alarmWindowMinutes * MINUTE_MS;
    if (!inWindow || !(await this.once.claim(`ANNIVERSARY:${couple.id}:${today}`))) return;

    const label =
      anniversary.kind === 'DAYS' ? `${anniversary.value}일` : `${anniversary.value}주년`;
    for (const member of couple.members) {
      await this.notifications.notify({
        recipientId: member.userId,
        type: NotificationType.ANNIVERSARY,
        coupleId: couple.id,
        params: { anniversaryLabel: label },
      });
    }
  }
}
