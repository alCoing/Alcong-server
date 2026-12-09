/** 같이 그리기 관련 수치 (명세 §4.9) */
export const CANVAS_CONFIG = {
  /** canvas:points 한 묶음(30~50ms)의 최대 좌표 수 */
  maxPointsPerBatch: 500,
  /** 완성 스트로크 하나의 최대 좌표 수 */
  maxPointsPerStroke: 10_000,
  maxColorLength: 32,
  maxStrokeWidth: 200,
  /** 소켓당 초당 이벤트 상한 (중계만 하는 이벤트) */
  rateLimitPerSecond: {
    points: 60,
    cursor: 30,
  },
} as const;
