/** 레이트 리밋 (명세 §4.15). 고정 창(window) 기준 */
export const RATE_LIMITS = {
  /** IP 기준 */
  login: { limit: 20, windowSeconds: 60, by: 'ip' },
  refresh: { limit: 30, windowSeconds: 60, by: 'ip' },
  /** 사용자 기준, REST·소켓 합산 */
  chatSend: { limit: 30, windowSeconds: 60, by: 'user' },
  /** 위치 배치 업로드. 앱은 보통 10~30초마다 올린다 */
  locationUpload: { limit: 60, windowSeconds: 60, by: 'user' },
  /** 데이트 사진 등록. 한 번에 여러 장 고를 수 있어 넉넉하게 */
  datePhoto: { limit: 120, windowSeconds: 60, by: 'user' },
} as const satisfies Record<string, { limit: number; windowSeconds: number; by: 'ip' | 'user' }>;

export type RateLimitName = keyof typeof RATE_LIMITS;

/** 소켓 연결 하나의 초당 이벤트 상한(모든 이벤트 합) */
export const SOCKET_EVENTS_PER_SECOND = 30;
