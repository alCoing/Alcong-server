/** 경험치 규칙 (명세 §4.6). 커플 공용, 커플 시간대 기준 하루 */
export enum XpKind {
  TOPIC_BOTH = 'TOPIC_BOTH',
  STREAK_BONUS = 'STREAK_BONUS',
  DRAWING_SENT = 'DRAWING_SENT',
  CHAT = 'CHAT',
  FEED = 'FEED',
  PET = 'PET',
  BOTH_ACTIVE = 'BOTH_ACTIVE',
}

export const XP_CONFIG = {
  /** 하루 획득 상한 */
  dailyCap: 150,
  amounts: {
    [XpKind.TOPIC_BOTH]: 30,
    /** 연속 일수 × 이 값 */
    [XpKind.STREAK_BONUS]: 5,
    [XpKind.DRAWING_SENT]: 10,
    [XpKind.CHAT]: 2,
    /** 값 미확정 (설정값) */
    [XpKind.FEED]: 2,
    /** 값 미확정 (설정값) */
    [XpKind.PET]: 1,
    /** 값 미확정 (설정값) */
    [XpKind.BOTH_ACTIVE]: 10,
  },
  /** 채팅 경험치 하루 횟수 */
  chatDailyLimit: 5,
} as const;

/** 앱의 "경험치 얻는 법" 화면용 표 */
export const XP_RULES = [
  { kind: XpKind.TOPIC_BOTH, label: '오늘의 주제 둘 다 완료', amount: 30, limit: '하루 1회' },
  {
    kind: XpKind.STREAK_BONUS,
    label: '연속 완료 보너스',
    amount: 5,
    limit: '연속 일수 × 5 (하루 상한 내)',
  },
  { kind: XpKind.DRAWING_SENT, label: '그림 보내기', amount: 10, limit: '하루 상한 내' },
  { kind: XpKind.CHAT, label: '채팅', amount: 2, limit: '하루 5번까지' },
  { kind: XpKind.FEED, label: '밥 주기', amount: 2, limit: '하루 3번' },
  { kind: XpKind.PET, label: '쓰다듬기', amount: 1, limit: '하루 5번' },
  { kind: XpKind.BOTH_ACTIVE, label: '둘 다 같은 날 활동', amount: 10, limit: '하루 1회' },
].map((rule) => ({ ...rule, amount: XP_CONFIG.amounts[rule.kind] }));
