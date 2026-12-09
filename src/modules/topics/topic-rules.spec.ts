import {
  dayStatus,
  effectiveStreak,
  isPartnerEntryVisible,
  nextStreak,
  viewerStatus,
} from './topic-rules';

describe('topic-rules', () => {
  it('computes viewer status', () => {
    expect(viewerStatus(false, false, false)).toBe('NOT_STARTED');
    expect(viewerStatus(true, false, false)).toBe('MINE_ONLY');
    expect(viewerStatus(false, true, false)).toBe('PARTNER_ONLY');
    expect(viewerStatus(true, true, false)).toBe('BOTH');
    expect(viewerStatus(true, true, true)).toBe('BOTH');
    expect(viewerStatus(false, true, true)).toBe('EXPIRED_ONE');
    expect(viewerStatus(false, false, true)).toBe('EXPIRED_NONE');
  });

  it('computes day status', () => {
    expect([0, 1, 2].map(dayStatus)).toEqual(['NONE', 'ONE', 'BOTH']);
  });

  it('hides the partner entry until reveal, shows solo entries after the deadline', () => {
    const deadlineAt = new Date('2026-12-10T15:00:00Z');
    const before = new Date('2026-12-10T14:59:59Z');
    expect(isPartnerEntryVisible({ revealedAt: null, deadlineAt }, before)).toBe(false);
    expect(isPartnerEntryVisible({ revealedAt: before, deadlineAt }, before)).toBe(true);
    expect(isPartnerEntryVisible({ revealedAt: null, deadlineAt }, deadlineAt)).toBe(true);
  });

  it('continues, keeps or restarts the streak', () => {
    expect(nextStreak(null, 0, '2026-12-10')).toBe(1);
    expect(nextStreak('2026-12-09', 3, '2026-12-10')).toBe(4);
    expect(nextStreak('2026-12-10', 4, '2026-12-10')).toBe(4);
    expect(nextStreak('2026-12-08', 3, '2026-12-10')).toBe(1);
  });

  it('treats the streak as broken when yesterday was missed', () => {
    expect(effectiveStreak('2026-12-09', 3, '2026-12-10')).toBe(3);
    expect(effectiveStreak('2026-12-10', 3, '2026-12-10')).toBe(3);
    expect(effectiveStreak('2026-12-08', 3, '2026-12-10')).toBe(0);
    expect(effectiveStreak(null, 0, '2026-12-10')).toBe(0);
  });
});
