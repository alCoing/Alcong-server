/** 실시간(소켓) 관련 수치 (명세 §4.7, §7) */
export const REALTIME_CONFIG = {
  /** 상대가 앱 밖일 때 "그리는 중" 푸시 최소 간격 */
  partnerDrawingPushIntervalMinutes: 10,
} as const;
