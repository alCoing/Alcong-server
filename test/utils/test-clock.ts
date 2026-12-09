import { Clock } from '../../src/common/time/clock';

/** 테스트용 시계. set/advance 로 시간을 고정·이동한다 */
export class TestClock extends Clock {
  private current = new Date('2026-12-10T03:00:00.000Z'); // KST 12:00

  now(): Date {
    return new Date(this.current);
  }

  set(iso: string | Date): void {
    this.current = new Date(iso);
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }

  advanceMinutes(minutes: number): void {
    this.advance(minutes * 60_000);
  }

  advanceHours(hours: number): void {
    this.advance(hours * 3_600_000);
  }

  advanceDays(days: number): void {
    this.advance(days * 86_400_000);
  }
}
