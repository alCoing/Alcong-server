import { DateTime } from 'luxon';
import { COUPLE_CONFIG } from '../../config/couple';
import { addDays, diffDays, LocalDate } from '../../common/time/local-date';

export type AnniversaryKind = 'DAYS' | 'YEARS';

export interface Anniversary {
  kind: AnniversaryKind;
  /** DAYS: 100, 200 … / YEARS: 1, 2 … */
  value: number;
  date: LocalDate;
  /** 오늘부터 남은 일수 (당일 0) */
  daysLeft: number;
}

/** D+N = (오늘 − 사귄 날) + 1. 사귄 날 = 1일 */
export function dayCount(startedAt: LocalDate, today: LocalDate): number {
  return diffDays(startedAt, today) + 1;
}

/** 오늘 포함, 가장 가까운 다음 기념일(100일 단위 / 매년) */
export function nextAnniversary(startedAt: LocalDate, today: LocalDate): Anniversary {
  const step = COUPLE_CONFIG.anniversary.dayStep;
  const count = Math.max(dayCount(startedAt, today), 1);
  const dayValue = Math.ceil(count / step) * step;
  const dayDate = addDays(startedAt, dayValue - 1);

  const start = DateTime.fromISO(startedAt, { zone: 'UTC' });
  let years = Math.max(1, DateTime.fromISO(today, { zone: 'UTC' }).year - start.year);
  let yearDate = start.plus({ years }).toISODate()!;
  while (yearDate < today) {
    years += 1;
    yearDate = start.plus({ years }).toISODate()!;
  }
  while (years > 1 && start.plus({ years: years - 1 }).toISODate()! >= today) {
    years -= 1;
    yearDate = start.plus({ years }).toISODate()!;
  }

  const days: Anniversary = {
    kind: 'DAYS',
    value: dayValue,
    date: dayDate,
    daysLeft: diffDays(today, dayDate),
  };
  const yearly: Anniversary = {
    kind: 'YEARS',
    value: years,
    date: yearDate,
    daysLeft: diffDays(today, yearDate),
  };
  return yearly.date < days.date ? yearly : days;
}

/** 오늘이 기념일이면 그 기념일 */
export function anniversaryOn(startedAt: LocalDate, today: LocalDate): Anniversary | null {
  const next = nextAnniversary(startedAt, today);
  return next.daysLeft === 0 ? next : null;
}
