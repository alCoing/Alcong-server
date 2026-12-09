/** 펫 수치 (명세 §4.5). 값 미확정 항목은 기획 확정 시 여기만 바꾼다 */
export const PET_CONFIG = {
  nameMaxLength: 8,
  xpPerLevel: 100,
  /** 이 레벨부터 ADULT */
  adultLevel: 5,
  hunger: {
    initial: 20,
    /** 시간당 증가 */
    perHour: 4,
    /** 밥 주기 1회 */
    feed: -25,
    /** 이 값 이상이면 배고픔 푸시 (하루 1회) */
    hungryThreshold: 70,
  },
  affection: {
    initial: 50,
    /** 시간당 감소 */
    perHour: -1,
    /** 쓰다듬기 1회 */
    pet: 5,
  },
  statMin: 0,
  statMax: 100,
  daily: {
    feeds: 3,
    pets: 5,
  },
  /** 레벨별 펫 방 액자 수: minLevel 이상이면 count */
  frames: [
    { minLevel: 1, count: 1 },
    { minLevel: 3, count: 2 },
    { minLevel: 5, count: 3 },
    { minLevel: 8, count: 4 },
    { minLevel: 12, count: 6 },
  ],
} as const;

/** 펫 방 꾸미기 아이템 카탈로그 (값 미확정, 시드로 DB 에 반영) */
export const ROOM_ITEMS = [
  { id: 'ROUND_RUG', name: '동그란 러그', unlockLevel: 1 },
  { id: 'MUSHROOM_LAMP', name: '버섯 조명', unlockLevel: 2 },
  { id: 'SMALL_SOFA', name: '작은 소파', unlockLevel: 3 },
  { id: 'PLANT_POT', name: '작은 화분', unlockLevel: 4 },
  { id: 'BOOKSHELF', name: '책장', unlockLevel: 6 },
  { id: 'STAR_MOBILE', name: '별 모빌', unlockLevel: 8 },
] as const;

export function frameCount(level: number): number {
  let count = 0;
  for (const tier of PET_CONFIG.frames) if (level >= tier.minLevel) count = tier.count;
  return count;
}
