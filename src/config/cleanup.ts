/** 정리 작업 설정 (명세 §8) */
export const CLEANUP_CONFIG = {
  /** presign 후 이 시간이 지나도 리소스에 연결되지 않은 업로드는 삭제 */
  orphanUploadHours: 24,
  /** 앱 내 알림 보관 기간 */
  notificationRetentionDays: 90,
  /** 한 번에 정리할 해제 커플 수 */
  purgeBatchSize: 50,
  /** 데이트 종료 후 이 기간이 지나면 원본 위치 포인트 삭제 (지도는 단순화한 경로로 계속 보임) */
  rawLocationRetentionDays: 30,
  /** 한 번에 원본 포인트를 지울 데이트 수 */
  rawLocationBatchSize: 200,
} as const;
