import { TOPIC_CONFIG } from '../../config/topic';
import { addDays, LocalDate } from '../../common/time/local-date';

export enum TopicStatus {
  NOT_STARTED = 'NOT_STARTED',
  MINE_ONLY = 'MINE_ONLY',
  PARTNER_ONLY = 'PARTNER_ONLY',
  BOTH = 'BOTH',
  EXPIRED_ONE = 'EXPIRED_ONE',
  EXPIRED_NONE = 'EXPIRED_NONE',
}

/** 달력·요일 표시용 커플 단위 상태 */
export enum DayStatus {
  BOTH = 'BOTH',
  ONE = 'ONE',
  NONE = 'NONE',
}

export function viewerStatus(mine: boolean, partner: boolean, expired: boolean): TopicStatus {
  if (mine && partner) return TopicStatus.BOTH;
  if (expired) return mine || partner ? TopicStatus.EXPIRED_ONE : TopicStatus.EXPIRED_NONE;
  if (mine) return TopicStatus.MINE_ONLY;
  if (partner) return TopicStatus.PARTNER_ONLY;
  return TopicStatus.NOT_STARTED;
}

export function dayStatus(entryCount: number): DayStatus {
  if (entryCount >= 2) return DayStatus.BOTH;
  return entryCount === 1 ? DayStatus.ONE : DayStatus.NONE;
}

/**
 * 동시 공개 규칙: 상대 그림은 둘 다 제출(공개)된 뒤에만 보인다.
 * 마감 후 한 명만 제출한 경우는 설정에 따라 둘 다 볼 수 있다.
 */
export function isPartnerEntryVisible(
  topic: { revealedAt: Date | null; deadlineAt: Date },
  now: Date,
): boolean {
  if (topic.revealedAt) return true;
  return TOPIC_CONFIG.showSoloEntryAfterDeadline && now >= topic.deadlineAt;
}

/** 공개된 날 기준 새 연속 일수 */
export function nextStreak(
  lastStreakDate: LocalDate | null,
  streak: number,
  date: LocalDate,
): number {
  if (lastStreakDate === date) return streak;
  if (lastStreakDate === addDays(date, -1)) return streak + 1;
  return 1;
}

/** 어제까지 이어지지 않았으면 끊긴 것 (0) */
export function effectiveStreak(
  lastStreakDate: LocalDate | null,
  streak: number,
  today: LocalDate,
): number {
  if (!lastStreakDate) return 0;
  return lastStreakDate >= addDays(today, -1) ? streak : 0;
}
