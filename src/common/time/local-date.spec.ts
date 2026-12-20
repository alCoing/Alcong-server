import {
  addDays,
  dbToLocalDate,
  diffDays,
  endOfLocalDay,
  isValidTimezone,
  localDateToDb,
  localTimeToInstant,
  monthRange,
  startOfLocalDay,
  toLocalDate,
} from './local-date';

describe('local-date', () => {
  it('uses the given timezone, not the server timezone', () => {
    // 2026-12-09 15:30 UTC = 2026-12-10 00:30 KST
    const instant = new Date('2026-12-09T15:30:00Z');
    expect(toLocalDate(instant, 'Asia/Seoul')).toBe('2026-12-10');
    expect(toLocalDate(instant, 'UTC')).toBe('2026-12-09');
  });

  it('computes local midnight boundaries', () => {
    expect(startOfLocalDay('2026-12-10', 'Asia/Seoul').toISOString()).toBe(
      '2026-12-09T15:00:00.000Z',
    );
    expect(endOfLocalDay('2026-12-10', 'Asia/Seoul').toISOString()).toBe(
      '2026-12-10T15:00:00.000Z',
    );
  });

  it('round-trips db dates', () => {
    expect(dbToLocalDate(localDateToDb('2026-02-28'))).toBe('2026-02-28');
  });

  it('adds and diffs days across month boundaries', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(diffDays('2026-12-01', '2026-12-10')).toBe(9);
  });

  it('converts local HH:mm to instant', () => {
    expect(localTimeToInstant('2026-12-10', '09:00', 'Asia/Seoul').toISOString()).toBe(
      '2026-12-10T00:00:00.000Z',
    );
  });

  it('validates timezones', () => {
    expect(isValidTimezone('Asia/Seoul')).toBe(true);
    expect(isValidTimezone('Mars/Base')).toBe(false);
  });
});

describe('monthRange', () => {
  it('returns the first day of the month and of the next month', () => {
    expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', until: '2027-01-01' });
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', until: '2028-03-01' });
  });
});
