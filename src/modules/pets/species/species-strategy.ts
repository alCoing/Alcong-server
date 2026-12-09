import { PetSpecies } from '@prisma/client';

export interface SpeciesContext {
  /** 사귄 날짜 YYYY-MM-DD */
  startedAt: string;
  /** BIRTH_MONTH_SUM 용 (현재 수집 안 함) */
  birthMonths?: [number, number];
  /** QUIZ 용 각 문항 응답 (현재 화면 없음) */
  quizAnswers?: PetSpecies[];
}

/** 부화 시 종 배정 전략 */
export interface SpeciesStrategy {
  assign(ctx: SpeciesContext): PetSpecies;
}

export const SPECIES_ORDER: PetSpecies[] = [
  PetSpecies.ALKONG,
  PetSpecies.DALKONG,
  PetSpecies.KONGKONG,
];

export const SPECIES_STRATEGY = Symbol('SPECIES_STRATEGY');
