import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { Clock } from '../../common/time/clock';
import { COUPLE_CONFIG } from '../../config/couple';
import { REDIS } from '../../redis/redis.module';

const { maxFailures, lockSeconds } = COUPLE_CONFIG.inviteCode;
const FAIL_TTL_SECONDS = 86_400;

const failKey = (userId: string) => `invite:fail:${userId}`;
const lockKey = (userId: string) => `invite:lock:${userId}`;

export interface AttemptDetails {
  failedAttempts: number;
  maxAttempts: number;
  remainingAttempts: number;
}

/** 초대 코드 입력 실패 제한: 사용자 기준 5회 연속 실패 시 1분 잠금 */
@Injectable()
export class InviteAttemptsService {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly clock: Clock,
  ) {}

  async assertNotLocked(userId: string): Promise<void> {
    const until = Number(await this.redis.get(lockKey(userId)));
    const now = this.clock.now().getTime();
    if (until > now) {
      throw new AppException(ErrorCode.INVITE_LOCKED, {
        retryAfterSeconds: Math.ceil((until - now) / 1000),
        lockedUntil: new Date(until).toISOString(),
      });
    }
  }

  async recordFailure(userId: string): Promise<AttemptDetails> {
    const failed = await this.redis.incr(failKey(userId));
    await this.redis.expire(failKey(userId), FAIL_TTL_SECONDS);
    if (failed >= maxFailures) {
      const until = this.clock.now().getTime() + lockSeconds * 1000;
      await this.redis
        .multi()
        .set(lockKey(userId), String(until), 'EX', lockSeconds * 2)
        .del(failKey(userId))
        .exec();
    }
    return {
      failedAttempts: failed,
      maxAttempts: maxFailures,
      remainingAttempts: Math.max(maxFailures - failed, 0),
    };
  }

  async reset(userId: string): Promise<void> {
    await this.redis.del(failKey(userId), lockKey(userId));
  }
}
