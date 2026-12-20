import { DateTime } from 'luxon';

/**
 * 시간대 유틸. "오늘", "자정", "하루 제한" 은 반드시 이 파일의 함수로만 계산한다.
 * local date 는 'YYYY-MM-DD' 문자열로 다루고, DB(@db.Date)에는 UTC 자정 Date 로 저장한다.
 */
export const DEFAULT_TIMEZONE = 'Asia/Seoul';

export type LocalDate = string;

/** 주어진 시각의 시간대 기준 날짜 */
export function toLocalDate(instant: Date, timezone: string): LocalDate {
  return DateTime.fromJSDate(instant, { zone: timezone }).toISODate()!;
}

/** local date 를 Prisma @db.Date 컬럼에 넣을 Date(UTC 자정)로 변환 */
export function localDateToDb(date: LocalDate): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

/** Prisma @db.Date 값을 local date 문자열로 변환 */
export function dbToLocalDate(value: Date): LocalDate {
  return value.toISOString().slice(0, 10);
}

/** 시간대 기준 해당 날짜의 시작 시각(자정) */
export function startOfLocalDay(date: LocalDate, timezone: string): Date {
  return DateTime.fromISO(date, { zone: timezone }).startOf('day').toJSDate();
}

/** 시간대 기준 다음 자정 (= 오늘의 마감) */
export function endOfLocalDay(date: LocalDate, timezone: string): Date {
  return DateTime.fromISO(date, { zone: timezone }).plus({ days: 1 }).startOf('day').toJSDate();
}

/** 날짜 더하기 */
export function addDays(date: LocalDate, days: number): LocalDate {
  return DateTime.fromISO(date, { zone: 'UTC' }).plus({ days }).toISODate()!;
}

/** b - a (일) */
export function diffDays(a: LocalDate, b: LocalDate): number {
  return Math.round(
    DateTime.fromISO(b, { zone: 'UTC' }).diff(DateTime.fromISO(a, { zone: 'UTC' }), 'days').days,
  );
}

/** 시간대 기준 특정 날짜의 HH:mm 시각 */
export function localTimeToInstant(date: LocalDate, hhmm: string, timezone: string): Date {
  const [hour, minute] = hhmm.split(':').map(Number);
  return DateTime.fromISO(date, { zone: timezone }).set({ hour, minute }).toJSDate();
}

export function isValidTimezone(timezone: string): boolean {
  return DateTime.local().setZone(timezone).isValid;
}

/** 'YYYY-MM' 달의 첫날과 다음 달 첫날 (local date, 끝은 미포함) */
export function monthRange(month: string): { from: LocalDate; until: LocalDate } {
  const first = DateTime.fromISO(`${month}-01`, { zone: 'utc' });
  return { from: first.toISODate()!, until: first.plus({ months: 1 }).toISODate()! };
}
