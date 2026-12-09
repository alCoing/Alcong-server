/** 레이트 리밋 (명세 §4.15). 고정 창(window) 기준 */
export const RATE_LIMITS = {
  /** IP 기준 */
  login: { limit: 20, windowSeconds: 60, by: 'ip' },
  refresh: { limit: 30, windowSeconds: 60, by: 'ip' },
  /** 사용자 기준, REST·소켓 합산 */
  chatSend: { limit: 30, windowSeconds: 60, by: 'user' },
} as const satisfies Record<string, { limit: number; windowSeconds: number; by: 'ip' | 'user' }>;

export type RateLimitName = keyof typeof RATE_LIMITS;

/**
 * 소켓 연결 하나의 초당 이벤트 상한(모든 이벤트 합).
 * 같이 그리기 points(초당 60) + cursor(초당 30) 를 넉넉히 넘게.
 */
export const SOCKET_EVENTS_PER_SECOND = 120;
