/** 커플 연결·정보 관련 수치 (명세 §4.3, §4.4, §4.14) */
export const COUPLE_CONFIG = {
  inviteCode: {
    length: 6,
    /** 헷갈리는 문자(0 O 1 I) 제외 */
    alphabet: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
    ttlHours: 24,
    maxFailures: 5,
    lockSeconds: 60,
  },
  nicknameMaxLength: 10,
  /** 연결 해제 후 데이터 보관 기간 */
  disconnectRetentionDays: 30,
  defaultTimezone: 'Asia/Seoul',
  anniversary: {
    /** 100일 단위 기념일 */
    dayStep: 100,
  },
} as const;
