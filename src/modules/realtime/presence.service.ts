import { BeforeApplicationShutdown, Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { findCoupleContext } from '../../common/guards/couple-member.guard';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { RealtimeService } from './realtime.service';

/** 소켓 presence:update payload */
export interface PresenceState {
  userId: string;
  online: boolean;
}

const key = (userId: string): string => `presence:${userId}:online`;

/**
 * 접속 상태. 여러 기기·여러 인스턴스를 고려해 Redis 에 사용자별 소켓 ID 집합으로 저장한다.
 * 집합이 비어 있지 않으면 온라인. 상태가 바뀔 때만 상대에게 presence:update 를 보낸다.
 */
@Injectable()
export class PresenceService implements BeforeApplicationShutdown {
  /** 서버 종료 중에는 소켓이 한꺼번에 끊기므로 상대에게 알리지 않는다 (adapter 연결이 먼저 닫힘) */
  private closing = false;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  beforeApplicationShutdown(): void {
    this.closing = true;
  }

  async state(userId: string): Promise<PresenceState> {
    return { userId, online: (await this.redis.scard(key(userId))) > 0 };
  }

  /** 소켓 연결: 상대 상태를 이 소켓에 보내고, 내가 새로 온라인이 됐으면 상대에게 알린다 */
  async connected(userId: string, socketId: string): Promise<void> {
    const couple = await findCoupleContext(this.prisma, userId);
    await this.mutate(
      userId,
      (m) => m.sadd(key(userId), socketId),
      couple ? [couple.coupleId] : [],
    );
    if (couple) {
      this.realtime.emitToSocket(socketId, 'presence:update', await this.state(couple.partnerId));
    }
  }

  /**
   * 소켓 종료. coupleIds 는 소켓이 들어 있던 커플 방(연결 해제된 커플에는 보내지 않도록 DB 대신 방 기준).
   */
  async disconnected(userId: string, socketId: string, coupleIds: string[]): Promise<void> {
    await this.mutate(userId, (m) => m.srem(key(userId), socketId), coupleIds);
  }

  /**
   * 죽은 인스턴스가 남긴 소켓 ID 정리. 먼저 저장된 ID 를 읽고 그다음 살아 있는 소켓을 조회해야
   * 그 사이 새로 연결된 소켓을 지우지 않는다.
   */
  async prune(liveSocketIds: () => Promise<Set<string>>): Promise<number> {
    const stored = new Map<string, string[]>();
    let cursor = '0';
    do {
      const [next, keys] = await this.redis.scan(cursor, 'MATCH', 'presence:*', 'COUNT', 200);
      cursor = next;
      for (const k of keys) {
        const match = /^presence:([^:]+):online$/.exec(k);
        if (!match) continue;
        stored.set(match[1], await this.redis.smembers(k));
      }
    } while (cursor !== '0');
    if (stored.size === 0) return 0;

    const live = await liveSocketIds();
    let removed = 0;
    for (const [userId, members] of stored) {
      const dead = members.filter((id) => !live.has(id));
      if (dead.length === 0) continue;
      removed += dead.length;
      const couple = await findCoupleContext(this.prisma, userId);
      await this.mutate(
        userId,
        (m) => m.srem(key(userId), ...dead),
        couple ? [couple.coupleId] : [],
      );
    }
    return removed;
  }

  /** 상태 변경 전후를 원자적으로 읽고, 바뀌었으면 상대에게 알린다 */
  private async mutate(
    userId: string,
    apply: (m: ReturnType<Redis['multi']>) => unknown,
    coupleIds: string[],
  ): Promise<void> {
    const m = this.redis.multi();
    m.scard(key(userId));
    apply(m);
    m.scard(key(userId));
    const results = await m.exec();
    if (!results) throw new Error('presence transaction aborted');
    const counts = results.map(([err, value]) => {
      if (err) throw err;
      return Number(value);
    });
    const before = counts[0] > 0;
    const after = counts.at(-1)! > 0;
    if (before === after || this.closing) return;

    for (const coupleId of coupleIds) {
      this.realtime.emitToCouple(coupleId, 'presence:update', { userId, online: after }, userId);
    }
  }
}
