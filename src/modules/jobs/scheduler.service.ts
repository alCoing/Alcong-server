import { Injectable, Logger } from '@nestjs/common';
import { Clock } from '../../common/time/clock';
import {
  dbToLocalDate,
  localDateToDb,
  localTimeToInstant,
  toLocalDate,
} from '../../common/time/local-date';
import { PET_CONFIG } from '../../config/pet';
import { TOPIC_CONFIG } from '../../config/topic';
import { PrismaService } from '../../prisma/prisma.service';
import { anniversaryOn } from '../couples/anniversary';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { NotifyOnceService } from '../notifications/notify-once.service';
import { currentStats } from '../pets/pet-math';
import { TopicsService } from '../topics/topics.service';
import { describeError } from '../../common/logging/describe-error';

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

/**
 * 예약 작업 본체. BullMQ 가 1분마다 tick, 1시간마다 checkPetHunger 를 부른다.
 * 모든 판정은 커플/사용자 시간대 기준이고, 발송은 NotifyOnce 로 멱등하다.
 */
@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly topics: TopicsService,
    private readonly notifications: NotificationsService,
    private readonly once: NotifyOnceService,
  ) {}

  async tick(): Promise<void> {
    const couples = await this.prisma.couple.findMany({
      where: { status: 'ACTIVE' },
      include: {
        members: {
          where: { active: true },
          include: { user: { select: { id: true, timezone: true, topicAlarmTime: true } } },
        },
      },
    });
    for (const couple of couples) {
      try {
        await this.processCouple(couple);
      } catch (e) {
        this.logger.error(`tick failed couple=${couple.id}: ${describeError(e)}`);
      }
    }
  }

  /** 배고픔 70% 이상 & 오늘 미발송이면 PET_HUNGRY (커플당 하루 1회) */
  async checkPetHunger(): Promise<void> {
    const now = this.clock.now();
    const pets = await this.prisma.pet.findMany({
      where: { stage: { not: 'EGG' }, couple: { status: 'ACTIVE' } },
      include: {
        couple: { select: { timezone: true, members: { where: { active: true } } } },
      },
    });
    for (const pet of pets) {
      if (currentStats(pet, now).hunger < PET_CONFIG.hunger.hungryThreshold) continue;
      const today = toLocalDate(now, pet.couple.timezone);
      if (pet.lastHungryPushDate && dbToLocalDate(pet.lastHungryPushDate) === today) continue;
      const day = localDateToDb(today);
      const claimed = await this.prisma.pet.updateMany({
        where: {
          id: pet.id,
          OR: [{ lastHungryPushDate: null }, { lastHungryPushDate: { not: day } }],
        },
        data: { lastHungryPushDate: day },
      });
      if (claimed.count === 0) continue;
      for (const member of pet.couple.members) {
        await this.notifications.notify({
          recipientId: member.userId,
          type: NotificationType.PET_HUNGRY,
          coupleId: pet.coupleId,
          params: { petName: pet.name ?? undefined },
        });
      }
    }
  }

  private async processCouple(couple: {
    id: string;
    timezone: string;
    startedAt: Date | null;
    members: { userId: string; user: { id: string; timezone: string; topicAlarmTime: string } }[];
  }): Promise<void> {
    const now = this.clock.now();
    const today = toLocalDate(now, couple.timezone);

    // 1) 커플 시간대 자정: 주제 배정 (+ 전날 연속 기록 판정)
    const coupleTopic = await this.topics.ensureFor(couple.id, today);
    const topic = await this.prisma.topic.findUniqueOrThrow({ where: { id: coupleTopic.topicId } });
    const entries = await this.prisma.topicEntry.findMany({
      where: { coupleTopicId: coupleTopic.id },
      select: { userId: true },
    });
    const submitted = new Set(entries.map((e) => e.userId));

    for (const { user } of couple.members) {
      // 2) 사용자별 알림 시각: 오늘의 주제 도착
      const userToday = toLocalDate(now, user.timezone);
      const alarmAt = localTimeToInstant(userToday, user.topicAlarmTime, user.timezone);
      if (
        this.inWindow(now, alarmAt) &&
        (await this.once.claim(`TOPIC_ARRIVED:${user.id}:${userToday}`))
      ) {
        await this.notifications.notify({
          recipientId: user.id,
          type: NotificationType.TOPIC_ARRIVED,
          coupleId: couple.id,
          params: { topicTitle: topic.title },
        });
      }

      // 3) 마감 2시간 전까지 미제출이면 1회
      const reminderAt = new Date(
        coupleTopic.deadlineAt.getTime() - TOPIC_CONFIG.deadlineReminderHours * HOUR_MS,
      );
      if (
        !submitted.has(user.id) &&
        now >= reminderAt &&
        now < coupleTopic.deadlineAt &&
        (await this.once.claim(`TOPIC_DEADLINE_SOON:${user.id}:${today}`))
      ) {
        await this.notifications.notify({
          recipientId: user.id,
          type: NotificationType.TOPIC_DEADLINE_SOON,
          coupleId: couple.id,
          params: { topicTitle: topic.title, hoursLeft: TOPIC_CONFIG.deadlineReminderHours },
        });
      }
    }

    // 4) 기념일 당일 09:00 (커플 시간대)
    if (couple.startedAt) {
      const anniversary = anniversaryOn(dbToLocalDate(couple.startedAt), today);
      const alarmAt = localTimeToInstant(today, TOPIC_CONFIG.anniversaryAlarmTime, couple.timezone);
      if (
        anniversary &&
        this.inWindow(now, alarmAt) &&
        (await this.once.claim(`ANNIVERSARY:${couple.id}:${today}`))
      ) {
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
  }

  /** 알림 시각부터 정해진 시간 창 안인지 (작업이 조금 늦어도 발송) */
  private inWindow(now: Date, at: Date): boolean {
    return now >= at && now.getTime() < at.getTime() + TOPIC_CONFIG.alarmWindowMinutes * MINUTE_MS;
  }
}
