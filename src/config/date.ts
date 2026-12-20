/** 데이트 기록 관련 수치 (명세 §4.5 ~ §4.9) */
export const DATE_CONFIG = {
  /** 이 시간이 지나도 진행 중이면 자동 종료 */
  maxActiveHours: 12,
  locations: {
    /** 한 번에 올릴 수 있는 포인트 수 */
    batchMax: 500,
    /** 정확도(m)가 이보다 나쁘면 버린다 */
    maxAccuracyM: 100,
    /** 종료 후에도 이 시간(분) 안에는 남은 포인트 업로드를 받는다 */
    lateUploadMinutes: 10,
    /** 서버 시각보다 이만큼(초)까지 앞선 기록 시각은 허용 (기기 시계 오차) */
    clockSkewSeconds: 60,
  },
} as const;
