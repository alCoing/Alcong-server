import { SPECIES_ORDER } from './species-strategy';
import { BirthMonthSumStrategy, MetDateStrategy, QuizStrategy, RandomStrategy } from './strategies';

describe('species strategies', () => {
  it('MET_DATE uses day % 3', () => {
    const s = new MetDateStrategy();
    expect(s.assign({ startedAt: '2026-09-03' })).toBe('ALKONG');
    expect(s.assign({ startedAt: '2026-09-04' })).toBe('DALKONG');
    expect(s.assign({ startedAt: '2026-09-05' })).toBe('KONGKONG');
    expect(s.assign({ startedAt: '2026-09-30' })).toBe('ALKONG');
  });

  it('BIRTH_MONTH_SUM uses month sum % 3 and falls back to MET_DATE', () => {
    const s = new BirthMonthSumStrategy();
    expect(s.assign({ startedAt: '2026-09-03', birthMonths: [3, 4] })).toBe('DALKONG');
    expect(s.assign({ startedAt: '2026-09-05' })).toBe('KONGKONG');
  });

  it('QUIZ uses the majority and falls back to MET_DATE on ties', () => {
    const s = new QuizStrategy();
    expect(
      s.assign({ startedAt: '2026-09-03', quizAnswers: ['DALKONG', 'DALKONG', 'ALKONG'] }),
    ).toBe('DALKONG');
    expect(
      s.assign({ startedAt: '2026-09-05', quizAnswers: ['DALKONG', 'ALKONG'] }),
    ).toBe('KONGKONG');
  });

  it('RANDOM returns a valid species', () => {
    expect(SPECIES_ORDER).toContain(new RandomStrategy().assign());
  });
});
