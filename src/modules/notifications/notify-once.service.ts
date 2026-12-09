import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS } from '../../redis/redis.module';

const DEFAULT_TTL_SECONDS = 2 * 86_400;

/** 같은 알림을 한 번만 보내기 위한 Redis 키 (작업 재시도·여러 인스턴스에서도 안전) */
@Injectable()
export class NotifyOnceService {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** 처음이면 true */
  async claim(key: string, ttlSeconds = DEFAULT_TTL_SECONDS): Promise<boolean> {
    const result = await this.redis.set(`notify:once:${key}`, '1', 'EX', ttlSeconds, 'NX');
    return result === 'OK';
  }
}
