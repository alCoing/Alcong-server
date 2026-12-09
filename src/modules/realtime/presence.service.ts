import { BeforeApplicationShutdown, Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { findCoupleContext } from '../../common/guards/couple-member.guard';
import { Clock } from '../../common/time/clock';
import { REALTIME_CONFIG } from '../../config/realtime';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeService } from './realtime.service';

/** 소켓 presence:update payload */
export interface PresenceState {
  userId: string;
  online: boolean;
  /** 같이 그리기 캔버스에 있음 */
  inCanvas: boolean;
  /** 오늘의 주제 그리는 중 */
  inTopicCanvas: boolean;
}

type PresenceSet = 'online' | 'canvas' | 'topic';
const SETS: readonly PresenceSet[] = ['online', 'canvas', 'topic'];

const key = (userId: string, set: PresenceSet): string => `presence:${userId}:${set}`;

/** 마지막 발송 후 간격이 지났을 때만 기록하고 1 반환 (원자적) */
const THROTTLE_SCRIPT = `
local last = redis.call('GET', KEYS[1])
if last and tonumber(ARGV[1]) - tonumber(last) < tonumber(ARGV[2]) then return 0 end
redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2])
return 1`;

/**
 * 접속 상태. 여러 기기·여러 인스턴스를 고려해 Redis 에 사용자별 소켓 ID 집합으로 저장한다.
 * 집합이 비어 있지 않으면 해당 상태. 상태가 바뀔 때만 상대에게 presence:update 를 보낸다.
 */
@Injectable()
export class PresenceService implements BeforeApplicationShutdown {
  /** 서버 종료 중에는 소켓이 한꺼번에 끊기므로 상대에게 알리지 않는다 (adapter 연결이 먼저 닫힘) */
  private closing = false;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
  ) {}

  beforeApplicationShutdown(): void {
    this.closing = true;
  }

  async state(userId: string): Promise<PresenceState> {
    const pipeline = this.redis.multi();
    for (const set of SETS) pipeline.scard(key(userId, set));
    const [online, canvas, topic] = this.counts(await pipeline.exec());
    return toState(userId, online, canvas, topic);
  }

  /** 소켓 연결: 상대 상태를 이 소켓에 보내고, 내가 새로 온라인이 됐으면 상대에게 알린다 */
  async connected(userId: string, socketId: string): Promise<void> {
    const couple = await findCoupleContext(this.prisma, userId);
    await this.mutate(
      userId,
      (m) => m.sadd(key(userId, 'online'), socketId),
      couple ? [couple.coupleId] : [],
    );
    if (couple) {
      this.realtime.emitToSocket(socketId, 'presence:update', await this.state(couple.partnerId));
    }
  }

  /**
   * 소켓 종료: 이 소켓의 모든 상태를 지운다.
   * coupleIds 는 소켓이 들어 있던 커플 방(연결 해제된 커플에는 보내지 않도록 DB 대신 방 기준).
   */
  async disconnected(userId: string, socketId: string, coupleIds: string[]): Promise<void> {
    await this.mutate(
      userId,
      (m) => {
        for (const set of SETS) m.srem(key(userId, set), socketId);
      },
      coupleIds,
    );
  }

  /** 오늘의 주제 캔버스 입장/퇴장. 입장 시 상대가 앱 밖이면 "그리는 중" 푸시(간격 제한) */
  async setTopicCanvas(couple: CoupleContext, socketId: string, inCanvas: boolean): Promise<void> {
    const topicKey = key(couple.userId, 'topic');
    await this.mutate(
      couple.userId,
      (m) => (inCanvas ? m.sadd(topicKey, socketId) : m.srem(topicKey, socketId)),
      [couple.coupleId],
    );
    if (inCanvas) await this.notifyPartnerDrawing(couple);
  }

  /** 같이 그리기 캔버스 입장/퇴장 */
  async setCanvas(couple: CoupleContext, socketId: string, inCanvas: boolean): Promise<void> {
    const canvasKey = key(couple.userId, 'canvas');
    await this.mutate(
      couple.userId,
      (m) => (inCanvas ? m.sadd(canvasKey, socketId) : m.srem(canvasKey, socketId)),
      [couple.coupleId],
    );
  }

  /**
   * 죽은 인스턴스가 남긴 소켓 ID 정리. 먼저 저장된 ID 를 읽고 그다음 살아 있는 소켓을 조회해야
   * 그 사이 새로 연결된 소켓을 지우지 않는다.
   */
  async prune(liveSocketIds: () => Promise<Set<string>>): Promise<number> {
    const stored = new Map<string, Map<PresenceSet, string[]>>();
    let cursor = '0';
    do {
      const [next, keys] = await this.redis.scan(cursor, 'MATCH', 'presence:*', 'COUNT', 200);
      cursor = next;
      for (const k of keys) {
        const match = /^presence:([^:]+):(online|canvas|topic)$/.exec(k);
        if (!match) continue;
        const [, userId, set] = match;
        const members = await this.redis.smembers(k);
        if (!stored.has(userId)) stored.set(userId, new Map());
        stored.get(userId)!.set(set as PresenceSet, members);
      }
    } while (cursor !== '0');
    if (stored.size === 0) return 0;

    const live = await liveSocketIds();
    let removed = 0;
    for (const [userId, sets] of stored) {
      const dead = [...sets.values()].flat().filter((id) => !live.has(id));
      if (dead.length === 0) continue;
      removed += new Set(dead).size;
      const couple = await findCoupleContext(this.prisma, userId);
      await this.mutate(
        userId,
        (m) => {
          for (const set of SETS) m.srem(key(userId, set), ...dead);
        },
        couple ? [couple.coupleId] : [],
      );
    }
    return removed;
  }

  /** 세션이 끝나 캔버스 방이 비었을 때 두 사람의 캔버스 상태를 지운다 */
  async endCanvas(couple: CoupleContext): Promise<void> {
    for (const userId of [couple.userId, couple.partnerId]) {
      await this.mutate(userId, (m) => m.del(key(userId, 'canvas')), [couple.coupleId]);
    }
  }

  private async notifyPartnerDrawing(couple: CoupleContext): Promise<void> {
    const partner = await this.state(couple.partnerId);
    if (partner.online) return;
    const intervalMs = REALTIME_CONFIG.partnerDrawingPushIntervalMinutes * 60_000;
    const allowed = await this.redis.eval(
      THROTTLE_SCRIPT,
      1,
      `presence:partner_drawing_push:${couple.partnerId}`,
      this.clock.now().getTime(),
      intervalMs,
    );
    if (allowed !== 1) return;
    await this.notifications.notify({
      recipientId: couple.partnerId,
      type: NotificationType.PARTNER_DRAWING,
      coupleId: couple.coupleId,
    });
  }

  /** 상태 변경 전후를 원자적으로 읽고, 바뀌었으면 상대에게 알린다 */
  private async mutate(
    userId: string,
    apply: (m: ReturnType<Redis['multi']>) => unknown,
    coupleIds: string[],
  ): Promise<void> {
    const m = this.redis.multi();
    for (const set of SETS) m.scard(key(userId, set));
    apply(m);
    for (const set of SETS) m.scard(key(userId, set));
    const counts = this.counts(await m.exec());
    const before = toState(userId, counts[0], counts[1], counts[2]);
    const after = toState(
      userId,
      counts[counts.length - 3],
      counts[counts.length - 2],
      counts.at(-1)!,
    );
    if (sameState(before, after) || this.closing) return;

    for (const coupleId of coupleIds) {
      this.realtime.emitToCouple(coupleId, 'presence:update', after, userId);
    }
  }

  private counts(results: [Error | null, unknown][] | null): number[] {
    if (!results) throw new Error('presence transaction aborted');
    return results.map(([err, value]) => {
      if (err) throw err;
      return Number(value);
    });
  }
}

function toState(userId: string, online: number, canvas: number, topic: number): PresenceState {
  const isOnline = online > 0;
  return {
    userId,
    online: isOnline,
    // 연결이 남아 있을 때만 의미가 있다
    inCanvas: isOnline && canvas > 0,
    inTopicCanvas: isOnline && topic > 0,
  };
}

function sameState(a: PresenceState, b: PresenceState): boolean {
  return a.online === b.online && a.inCanvas === b.inCanvas && a.inTopicCanvas === b.inTopicCanvas;
}
