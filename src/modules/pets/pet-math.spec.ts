import { applyExp, currentStats, stageFor } from './pet-math';

describe('pet-math', () => {
  it('carries over extra exp across multiple levels', () => {
    expect(applyExp(1, 90, 30)).toEqual({ level: 2, exp: 20, leveledUp: true });
    expect(applyExp(1, 0, 250)).toEqual({ level: 3, exp: 50, leveledUp: true });
    expect(applyExp(2, 10, 5)).toEqual({ level: 2, exp: 15, leveledUp: false });
  });

  it('maps level to stage', () => {
    expect(stageFor(false, 9)).toBe('EGG');
    expect(stageFor(true, 4)).toBe('BABY');
    expect(stageFor(true, 5)).toBe('ADULT');
  });

  it('computes stats lazily and clamps 0..100', () => {
    const base = { stage: 'BABY' as const, hunger: 20, affection: 50 };
    const at = new Date('2026-12-10T00:00:00Z');
    expect(currentStats({ ...base, statsUpdatedAt: at }, new Date('2026-12-10T02:30:00Z'))).toEqual(
      { hunger: 30, affection: 48 },
    );
    expect(currentStats({ ...base, statsUpdatedAt: at }, new Date('2026-12-15T00:00:00Z'))).toEqual(
      { hunger: 100, affection: 0 },
    );
  });

  it('keeps egg stats frozen', () => {
    const at = new Date('2026-12-10T00:00:00Z');
    expect(
      currentStats(
        { stage: 'EGG', hunger: 20, affection: 50, statsUpdatedAt: at },
        new Date('2026-12-20T00:00:00Z'),
      ),
    ).toEqual({ hunger: 20, affection: 50 });
  });
});
