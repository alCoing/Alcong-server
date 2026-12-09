import { randomInt } from 'node:crypto';
import { PetSpecies } from '@prisma/client';
import { SPECIES_ORDER, SpeciesContext, SpeciesStrategy } from './species-strategy';

/** 기본: 사귄 날짜의 일(day) % 3 → 0 알콩이, 1 달콩이, 2 콩콩이 */
export class MetDateStrategy implements SpeciesStrategy {
  assign(ctx: SpeciesContext): PetSpecies {
    const day = Number(ctx.startedAt.slice(8, 10));
    return SPECIES_ORDER[day % SPECIES_ORDER.length];
  }
}

/** 두 사람 생월 합 % 3. 생년월일을 수집하지 않으므로 값이 없으면 MET_DATE */
export class BirthMonthSumStrategy implements SpeciesStrategy {
  private readonly fallback = new MetDateStrategy();

  assign(ctx: SpeciesContext): PetSpecies {
    if (!ctx.birthMonths) return this.fallback.assign(ctx);
    const sum = ctx.birthMonths[0] + ctx.birthMonths[1];
    return SPECIES_ORDER[sum % SPECIES_ORDER.length];
  }
}

/** 성향 질문 응답 다수결, 동점이거나 응답이 없으면 MET_DATE */
export class QuizStrategy implements SpeciesStrategy {
  private readonly fallback = new MetDateStrategy();

  assign(ctx: SpeciesContext): PetSpecies {
    const counts = new Map<PetSpecies, number>();
    for (const answer of ctx.quizAnswers ?? []) counts.set(answer, (counts.get(answer) ?? 0) + 1);
    const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    if (ranked.length === 0 || (ranked.length > 1 && ranked[0][1] === ranked[1][1])) {
      return this.fallback.assign(ctx);
    }
    return ranked[0][0];
  }
}

export class RandomStrategy implements SpeciesStrategy {
  assign(): PetSpecies {
    return SPECIES_ORDER[randomInt(SPECIES_ORDER.length)];
  }
}

export const STRATEGIES = {
  MET_DATE: MetDateStrategy,
  BIRTH_MONTH_SUM: BirthMonthSumStrategy,
  QUIZ: QuizStrategy,
  RANDOM: RandomStrategy,
} as const;
