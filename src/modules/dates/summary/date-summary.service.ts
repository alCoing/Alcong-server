import { Injectable, Logger } from '@nestjs/common';
import { DateStatus, SummaryStatus } from '@prisma/client';
import { DATE_CONFIG } from '../../../config/date';
import { PrismaService } from '../../../prisma/prisma.service';
import { GeocodingService } from '../../geocoding/geocoding.service';
import { NotificationType } from '../../notifications/notification-types';
import { NotificationsService } from '../../notifications/notifications.service';
import { RealtimeService } from '../../realtime/realtime.service';
import { detectStays, dropGlitches, pathLength, simplify, TrackPoint } from './geo';

const MINUTE_MS = 60_000;
const COORD_DECIMALS = 6;
const round = (v: number): number => Number(v.toFixed(COORD_DECIMALS));

/**
 * 데이트 요약 (명세 §4.7, §4.8): 대표 트랙으로 거리·경로·머문 곳을 계산하고 장소 이름을 붙인다.
 * 멱등: 다시 실행하면 같은 결과로 덮어쓴다. 사용자가 바꾼 장소 이름은 유지한다.
 */
@Injectable()
export class DateSummaryService {
  private readonly logger = new Logger(DateSummaryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly geocoding: GeocodingService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
  ) {}

  async summarize(dateId: string): Promise<void> {
    const date = await this.prisma.dateSession.findUnique({ where: { id: dateId } });
    // 원본 포인트를 지운 뒤에는 다시 계산하지 않는다 (요약이 비어 버림)
    if (!date || date.status !== DateStatus.ENDED || date.rawPurgedAt) return;

    const track = await this.representativeTrack(dateId, date.startedById);
    const { glitchSpeedMps, simplifyToleranceM } = DATE_CONFIG.summary;
    const clean = dropGlitches(track, glitchSpeedMps);
    const stays = detectStays(clean, {
      radiusM: DATE_CONFIG.stays.radiusM,
      minDurationMs: DATE_CONFIG.stays.minMinutes * MINUTE_MS,
      maxOutliers: DATE_CONFIG.stays.maxOutliers,
    });
    const places = await Promise.all(stays.map((s) => this.geocoding.lookup(s.lat, s.lng)));

    const durationSec = date.durationSec ?? 0;
    const staySec = stays.reduce((sum, s) => sum + s.durationSec, 0);
    const route = simplify(clean, simplifyToleranceM).map((p) => [round(p.lat), round(p.lng)]);

    const edited = await this.prisma.dateStay.findMany({
      where: { sessionId: dateId, nameEdited: true },
    });
    const editedBySeq = new Map(edited.map((s) => [s.seq, s.placeName]));

    await this.prisma.$transaction([
      this.prisma.dateStay.deleteMany({ where: { sessionId: dateId } }),
      this.prisma.dateStay.createMany({
        data: stays.map((s, seq) => ({
          sessionId: dateId,
          seq,
          lat: round(s.lat),
          lng: round(s.lng),
          arrivedAt: new Date(s.arrivedAt),
          leftAt: new Date(s.leftAt),
          durationSec: s.durationSec,
          placeName: editedBySeq.has(seq) ? editedBySeq.get(seq) : places[seq].placeName,
          address: places[seq].address,
          nameEdited: editedBySeq.has(seq),
        })),
      }),
      this.prisma.dateSession.update({
        where: { id: dateId },
        data: {
          summaryStatus: SummaryStatus.READY,
          distanceM: Math.round(pathLength(clean)),
          movingSec: Math.max(0, durationSec - staySec),
          route,
        },
      }),
    ]);

    // 처음 READY 가 됐을 때만 알린다 (재실행 시 중복 알림 방지)
    if (date.summaryStatus === SummaryStatus.READY) return;
    this.realtime.emitToCouple(date.coupleId, 'date:summary_ready', { dateId });
    const members = await this.prisma.coupleMember.findMany({
      where: { coupleId: date.coupleId, active: true },
      select: { userId: true },
    });
    for (const { userId } of members) {
      await this.notifications.notify({
        recipientId: userId,
        type: NotificationType.DATE_SUMMARY_READY,
        coupleId: date.coupleId,
        data: { dateId },
        deeplink: `alcong://dates/${dateId}`,
      });
    }
  }

  /** 재시도를 다 써도 실패하면 FAILED 로 남긴다 */
  async markFailed(dateId: string): Promise<void> {
    await this.prisma.dateSession.updateMany({
      where: { id: dateId, summaryStatus: SummaryStatus.PENDING },
      data: { summaryStatus: SummaryStatus.FAILED },
    });
    this.logger.warn(`summary failed dateId=${dateId}`);
  }

  /** 두 사람 트랙 중 포인트가 많은 쪽. 같으면 시작한 사람 */
  private async representativeTrack(dateId: string, startedById: string): Promise<TrackPoint[]> {
    const counts = await this.prisma.dateLocation.groupBy({
      by: ['userId'],
      where: { sessionId: dateId },
      _count: { _all: true },
    });
    if (counts.length === 0) return [];
    const [best] = counts.sort(
      (a, b) =>
        b._count._all - a._count._all ||
        Number(b.userId === startedById) - Number(a.userId === startedById),
    );
    const rows = await this.prisma.dateLocation.findMany({
      where: { sessionId: dateId, userId: best.userId },
      orderBy: { recordedAt: 'asc' },
      select: { lat: true, lng: true, recordedAt: true },
    });
    return rows.map((r) => ({ lat: r.lat, lng: r.lng, t: r.recordedAt.getTime() }));
  }
}
