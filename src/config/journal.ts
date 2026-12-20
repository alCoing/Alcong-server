/** 수첩 '우리들의 만남' 수치와 스티커 목록 (명세 §4.11) */
export const JOURNAL_CONFIG = {
  titleMaxLength: 40,
  noteMaxLength: 500,
  /** 페이지당 손그림·스티커 최대 개수 */
  attachmentsMax: 30,
  scaleMin: 0.2,
  scaleMax: 5,
  /** 한마디를 여러 번 고쳐도 상대에게 푸시는 이 시간(분)에 한 번 */
  notePushCooldownMinutes: 10,
} as const;

export type StickerCategory = 'MASCOT' | 'LOVE' | 'DECO' | 'PLACE';

/** 스티커 코드. 이미지는 앱에 내장되어 있고 서버는 코드만 검증한다 */
export const STICKERS: ReadonlyArray<{ code: string; category: StickerCategory }> = [
  { code: 'mascot_hello', category: 'MASCOT' },
  { code: 'mascot_love', category: 'MASCOT' },
  { code: 'mascot_cheer', category: 'MASCOT' },
  { code: 'mascot_sleepy', category: 'MASCOT' },
  { code: 'mascot_hungry', category: 'MASCOT' },
  { code: 'mascot_wow', category: 'MASCOT' },
  { code: 'heart_red', category: 'LOVE' },
  { code: 'heart_pink', category: 'LOVE' },
  { code: 'kiss', category: 'LOVE' },
  { code: 'ring', category: 'LOVE' },
  { code: 'star', category: 'DECO' },
  { code: 'sparkle', category: 'DECO' },
  { code: 'flower', category: 'DECO' },
  { code: 'ribbon', category: 'DECO' },
  { code: 'tape', category: 'DECO' },
  { code: 'cafe', category: 'PLACE' },
  { code: 'food', category: 'PLACE' },
  { code: 'movie', category: 'PLACE' },
  { code: 'camera', category: 'PLACE' },
  { code: 'walk', category: 'PLACE' },
];

export const STICKER_CODES: readonly string[] = STICKERS.map((s) => s.code);
