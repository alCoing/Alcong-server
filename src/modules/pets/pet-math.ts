import { PetStage } from '@prisma/client';
import { PET_CONFIG } from '../../config/pet';

const HOUR_MS = 3_600_000;

export function clampStat(value: number): number {
  return Math.min(PET_CONFIG.statMax, Math.max(PET_CONFIG.statMin, Math.round(value)));
}

/** 경험치 적용. 레벨업 시 초과분 이월 */
export function applyExp(
  level: number,
  exp: number,
  amount: number,
): { level: number; exp: number; leveledUp: boolean } {
  let nextLevel = level;
  let nextExp = exp + amount;
  while (nextExp >= PET_CONFIG.xpPerLevel) {
    nextExp -= PET_CONFIG.xpPerLevel;
    nextLevel += 1;
  }
  return { level: nextLevel, exp: nextExp, leveledUp: nextLevel > level };
}

/** 부화 후 단계: Lv.1~4 BABY, Lv.5 이상 ADULT */
export function stageFor(hatched: boolean, level: number): PetStage {
  if (!hatched) return PetStage.EGG;
  return level >= PET_CONFIG.adultLevel ? PetStage.ADULT : PetStage.BABY;
}

export interface StoredStats {
  stage: PetStage;
  hunger: number;
  affection: number;
  statsUpdatedAt: Date;
}

/** 조회 시점에 마지막 갱신 시각 기준으로 계산(lazy). 알 상태에서는 변하지 않는다 */
export function currentStats(pet: StoredStats, now: Date): { hunger: number; affection: number } {
  if (pet.stage === PetStage.EGG) return { hunger: pet.hunger, affection: pet.affection };
  const hours = Math.max(0, now.getTime() - pet.statsUpdatedAt.getTime()) / HOUR_MS;
  return {
    hunger: clampStat(pet.hunger + PET_CONFIG.hunger.perHour * hours),
    affection: clampStat(pet.affection + PET_CONFIG.affection.perHour * hours),
  };
}
