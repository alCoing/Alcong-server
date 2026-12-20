import { Injectable, Logger } from '@nestjs/common';
import { DateStatus } from '@prisma/client';
import { Clock } from '../../common/time/clock';
import { CLEANUP_CONFIG } from '../../config/cleanup';
import { PrismaService } from '../../prisma/prisma.service';
import { PresenceService } from '../realtime/presence.service';
import { RealtimeService } from '../realtime/realtime.service';
import { Storage } from '../storage/storage';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** 정리 작업. 모두 멱등이라 재시도·중복 실행에 안전하다 */
@Injectable()
export class CleanupService {
  private readonly logger = new Logger(CleanupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly storage: Storage,
    private readonly realtime: RealtimeService,
    private readonly presence: PresenceService,
  ) {}

  /** 보관 기간(purgeAfter)이 지난 해제 커플의 데이터와 파일 삭제. 사용자 계정은 남긴다 */
  async purgeDisconnectedCouples(): Promise<number> {
    const couples = await this.prisma.couple.findMany({
      where: { status: 'DISCONNECTED', purgeAfter: { lte: this.clock.now() } },
      select: { id: true },
      take: CLEANUP_CONFIG.purgeBatchSize,
    });
    for (const { id } of couples) {
      const uploads = await this.prisma.upload.findMany({
        where: { coupleId: id },
        select: { key: true },
      });
      // DB 에 없는 객체도 함께 (파일 먼저 지워 DB 삭제가 실패해도 다음 실행이 다시 시도)
      const listed = await this.storage.list(`couples/${id}/`);
      const keys = [...new Set([...uploads.map((u) => u.key), ...listed])];
      if (keys.length > 0) await this.storage.delete(keys);
      await this.prisma.$transaction([
        this.prisma.upload.deleteMany({ where: { coupleId: id } }),
        // 데이트(위치·머문 곳·사진·수첩)·채팅 등은 FK cascade 로 함께 삭제
        this.prisma.couple.deleteMany({ where: { id, status: 'DISCONNECTED' } }),
      ]);
    }
    if (couples.length > 0) this.logger.log(`purged couples=${couples.length}`);
    return couples.length;
  }

  /** 종료 후 보관 기간이 지난 데이트의 원본 위치 포인트 삭제. 요약(경로·머문 곳)은 남긴다 */
  async purgeRawLocations(): Promise<number> {
    const before = new Date(
      this.clock.now().getTime() - CLEANUP_CONFIG.rawLocationRetentionDays * DAY_MS,
    );
    const sessions = await this.prisma.dateSession.findMany({
      where: { status: DateStatus.ENDED, rawPurgedAt: null, endedAt: { lt: before } },
      select: { id: true },
      take: CLEANUP_CONFIG.rawLocationBatchSize,
    });
    let points = 0;
    for (const { id } of sessions) {
      const [{ count }] = await this.prisma.$transaction([
        this.prisma.dateLocation.deleteMany({ where: { sessionId: id } }),
        this.prisma.dateSession.update({
          where: { id },
          data: { rawPurgedAt: this.clock.now() },
        }),
      ]);
      points += count;
    }
    if (sessions.length > 0) {
      this.logger.log(`purged raw locations dates=${sessions.length} points=${points}`);
    }
    return sessions.length;
  }

  async deleteExpiredInviteCodes(): Promise<number> {
    const { count } = await this.prisma.inviteCode.deleteMany({
      where: { expiresAt: { lt: this.clock.now() } },
    });
    return count;
  }

  /** presign 후 연결되지 않은 업로드(앱이 올리다 만 파일) 삭제 */
  async deleteOrphanUploads(): Promise<number> {
    const before = new Date(
      this.clock.now().getTime() - CLEANUP_CONFIG.orphanUploadHours * HOUR_MS,
    );
    const orphans = await this.prisma.upload.findMany({
      where: { attachedAt: null, createdAt: { lt: before } },
      select: { key: true },
      take: 1000,
    });
    if (orphans.length === 0) return 0;
    const keys = orphans.map((u) => u.key);
    await this.storage.delete(keys);
    // 그 사이 연결된 키는 남긴다
    const { count } = await this.prisma.upload.deleteMany({
      where: { key: { in: keys }, attachedAt: null },
    });
    return count;
  }

  async deleteOldNotifications(): Promise<number> {
    const before = new Date(
      this.clock.now().getTime() - CLEANUP_CONFIG.notificationRetentionDays * DAY_MS,
    );
    const { count } = await this.prisma.notification.deleteMany({
      where: { createdAt: { lt: before } },
    });
    return count;
  }

  /** 비정상 종료한 인스턴스가 남긴 presence 정리 */
  prunePresence(): Promise<number> {
    return this.presence.prune(() => this.realtime.liveSocketIds());
  }

  async daily(): Promise<void> {
    await this.purgeDisconnectedCouples();
    await this.purgeRawLocations();
    await this.deleteOrphanUploads();
    await this.deleteOldNotifications();
  }

  async hourly(): Promise<void> {
    await this.deleteExpiredInviteCodes();
    await this.prunePresence();
  }
}
