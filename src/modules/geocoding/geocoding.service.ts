import { Inject, Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { DATE_CONFIG } from '../../config/date';
import { REDIS } from '../../redis/redis.module';
import { GeocodingProvider, PlaceInfo } from './geocoding-provider';

const DAY_SECONDS = 86_400;

/** 역지오코딩 + Redis 캐시. 실패하면 이름 없이(null) 돌려준다 */
@Injectable()
export class GeocodingService {
  private readonly logger = new Logger(GeocodingService.name);

  constructor(
    private readonly provider: GeocodingProvider,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async lookup(lat: number, lng: number): Promise<PlaceInfo> {
    const { cacheDecimals, cacheTtlDays } = DATE_CONFIG.geocoding;
    const key = `geo:${lat.toFixed(cacheDecimals)}:${lng.toFixed(cacheDecimals)}`;
    const cached = await this.redis.get(key);
    if (cached) return JSON.parse(cached) as PlaceInfo;

    try {
      const info = await this.provider.lookup(lat, lng);
      // 결과가 비었으면(키 미설정 등) 캐시하지 않아 나중에 다시 찾을 수 있게
      if (info.placeName || info.address) {
        await this.redis.set(key, JSON.stringify(info), 'EX', cacheTtlDays * DAY_SECONDS);
      }
      return info;
    } catch (e) {
      // 좌표는 남기지 않는다
      this.logger.warn(`geocoding failed: ${e instanceof Error ? e.message : 'unknown'}`);
      return { placeName: null, address: null };
    }
  }
}
