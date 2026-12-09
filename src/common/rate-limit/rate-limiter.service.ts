import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { RATE_LIMITS, RateLimitName } from '../../config/rate-limit';
import { REDIS } from '../../redis/redis.module';
import { AppException } from '../errors/app.exception';
import { ErrorCode } from '../errors/error-code';
import { Clock } from '../time/clock';

/**
 * Redis 고정 창 카운터. 여러 인스턴스가 같은 한도를 공유한다.
 * 창 번호는 Clock 기준이라 테스트에서 시간을 옮겨 검증할 수 있다.
 */
@Injectable()
export class RateLimiter {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly clock: Clock,
  ) {}

  /** 한도를 넘으면 TOO_MANY_REQUESTS (details.retryAfterSeconds) */
  async consume(name: RateLimitName, subject: string): Promise<void> {
    const { limit, windowSeconds } = RATE_LIMITS[name];
    const windowMs = windowSeconds * 1000;
    const now = this.clock.now().getTime();
    const window = Math.floor(now / windowMs);
    const key = `rl:${name}:${subject}:${window}`;
    const [[, count]] = (await this.redis
      .multi()
      .incr(key)
      .pexpire(key, windowMs * 2)
      .exec()) as [[Error | null, number]];
    if (count > limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil(((window + 1) * windowMs - now) / 1000));
      throw new AppException(ErrorCode.TOO_MANY_REQUESTS, { limit, retryAfterSeconds });
    }
  }
}
