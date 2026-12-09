import { anniversaryOn, dayCount, nextAnniversary } from './anniversary';

describe('anniversary', () => {
  it('counts the first day as day 1', () => {
    expect(dayCount('2026-12-10', '2026-12-10')).toBe(1);
    expect(dayCount('2026-09-05', '2026-12-10')).toBe(97);
  });

  it('finds the next 100-day milestone', () => {
    expect(nextAnniversary('2026-09-05', '2026-12-10')).toEqual({
      kind: 'DAYS',
      value: 100,
      date: '2026-12-13',
      daysLeft: 3,
    });
  });

  it('includes today when today is the milestone', () => {
    expect(nextAnniversary('2026-09-05', '2026-12-13')).toMatchObject({ value: 100, daysLeft: 0 });
    expect(anniversaryOn('2026-09-05', '2026-12-13')).toMatchObject({ kind: 'DAYS', value: 100 });
    expect(anniversaryOn('2026-09-05', '2026-12-12')).toBeNull();
  });

  it('prefers a yearly anniversary when it comes first', () => {
    // 2025-12-20 시작: 1주년 2026-12-20 (D+366), 400일 2027-01-23
    expect(nextAnniversary('2025-12-20', '2026-12-10')).toEqual({
      kind: 'YEARS',
      value: 1,
      date: '2026-12-20',
      daysLeft: 10,
    });
  });

  it('moves to the next year after the anniversary passes', () => {
    expect(nextAnniversary('2024-03-01', '2026-03-02')).toMatchObject({ kind: 'DAYS' });
    const next = nextAnniversary('2024-03-01', '2026-12-10');
    expect(next.date <= '2027-03-01').toBe(true);
  });

  it('handles a Feb 29 start', () => {
    expect(nextAnniversary('2024-02-29', '2025-02-20')).toMatchObject({
      kind: 'YEARS',
      value: 1,
      date: '2025-02-28',
    });
  });
});
