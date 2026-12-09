/** 위젯 관련 설정 (명세 §4.10) */
export const WIDGET_CONFIG = {
  /** /widgets/snapshot 캐시 시간(짧게). presigned URL 만료(15분)보다 훨씬 짧아야 한다 */
  cacheMaxAgeSeconds: 60,
} as const;
