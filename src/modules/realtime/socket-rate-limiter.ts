import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';

interface Window {
  second: number;
  count: number;
}

/**
 * 소켓별 초당 이벤트 상한(메모리). 소켓은 한 인스턴스에 붙어 있으므로 Redis 가 필요 없다.
 * 시각은 주입한 Clock 값(ms)을 받는다.
 */
export class SocketRateLimiter {
  private readonly windows = new WeakMap<object, Map<string, Window>>();

  /** 상한을 넘으면 TOO_MANY_REQUESTS */
  hit(socket: object, event: string, limitPerSecond: number, nowMs: number): void {
    const second = Math.floor(nowMs / 1000);
    let events = this.windows.get(socket);
    if (!events) {
      events = new Map();
      this.windows.set(socket, events);
    }
    const current = events.get(event);
    const window = current && current.second === second ? current : { second, count: 0 };
    window.count += 1;
    events.set(event, window);
    if (window.count > limitPerSecond) {
      throw new AppException(ErrorCode.TOO_MANY_REQUESTS, { event, limitPerSecond });
    }
  }
}
