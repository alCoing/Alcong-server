/** 정리 작업 설정 (명세 §8) */
export const CLEANUP_CONFIG = {
  /** presign 후 이 시간이 지나도 리소스에 연결되지 않은 업로드는 삭제 */
  orphanUploadHours: 24,
  /** 앱 내 알림 보관 기간 */
  notificationRetentionDays: 90,
  /** 한 번에 정리할 해제 커플 수 */
  purgeBatchSize: 50,
} as const;
