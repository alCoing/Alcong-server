import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { DateSession, DateStatus, Prisma } from '@prisma/client';
import { Queue } from 'bullmq';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { RateLimiter } from '../../common/rate-limit/rate-limiter.service';
import { Clock } from '../../common/time/clock';
import { localDateToDb, toLocalDate } from '../../common/time/local-date';
import { DATE_CONFIG } from '../../config/date';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeService } from '../realtime/realtime.service';
import { DateDto } from './dto/date.dto';
import { UploadLocationsDto, UploadLocationsResultDto } from './dto/location.dto';
import { StayDto, UpdateStayDto } from './dto/stay.dto';
import { DATE_QUEUE, DateJobData, DateJobName } from './dates.processor';

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

export interface StartResult {
  date: DateDto;
  /** 새로 만들었으면 true, 진행 중 데이트에 합류했으면 false */
  created: boolean;
}

/**
 * 데이트 세션: 시작·종료·자동 종료·위치 업로드 (명세 §4.5, §4.6).
 * 커플당 진행 중 데이트 1개는 DB 부분 유니크 인덱스가 보장한다.
 */
@Injectable()
export class DatesService {
  private readonly logger = new Logger(DatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
    private readonly limiter: RateLimiter,
    @InjectQueue(DATE_QUEUE) private readonly queue: Queue<DateJobData>,
  ) {}

  async start(couple: CoupleContext): Promise<StartResult> {
    const active = await this.findActive(couple.coupleId);
    if (active) return { date: DateDto.from(active), created: false };

    const now = this.clock.now();
    let date: DateSession;
    try {
      date = await this.prisma.dateSession.create({
        data: {
          coupleId: couple.coupleId,
          startedById: couple.userId,
          startedAt: now,
          localDate: localDateToDb(toLocalDate(now, couple.timezone)),
          createdAt: now,
        },
      });
    } catch (e) {
      // 둘이 거의 동시에 시작: 먼저 만들어진 데이트에 합류
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const existing = await this.findActive(couple.coupleId);
        if (existing) return { date: DateDto.from(existing), created: false };
      }
      throw e;
    }

    const view = DateDto.from(date);
    this.realtime.emitToCouple(couple.coupleId, 'date:started', view);
    await this.notifications.notify({
      recipientId: couple.partnerId,
      type: NotificationType.DATE_STARTED,
      coupleId: couple.coupleId,
      data: { dateId: date.id },
    });
    return { date: view, created: true };
  }

  async active(couple: CoupleContext): Promise<DateDto | null> {
    const date = await this.findActive(couple.coupleId);
    return date ? DateDto.from(date) : null;
  }

  /** 종료. 이미 끝난 데이트면 그대로 돌려준다(재시도 안전) */
  async end(couple: CoupleContext, id: string): Promise<DateDto> {
    const date = await this.findInCouple(couple, id);
    if (date.status === DateStatus.ENDED) return DateDto.from(date);
    const ended = await this.close(date, this.clock.now(), couple.userId);
    return DateDto.from(ended ?? (await this.findInCouple(couple, id)));
  }

  /** 최대 진행 시간을 넘긴 데이트 자동 종료. 종료 시각은 마지막 위치 포인트(없으면 시작 + 최대 시간) */
  async autoEndStale(): Promise<number> {
    const maxMs = DATE_CONFIG.maxActiveHours * HOUR_MS;
    const stale = await this.prisma.dateSession.findMany({
      where: {
        status: DateStatus.ACTIVE,
        startedAt: { lt: new Date(this.clock.now().getTime() - maxMs) },
      },
    });
    let count = 0;
    for (const date of stale) {
      const last = await this.prisma.dateLocation.aggregate({
        where: { sessionId: date.id },
        _max: { recordedAt: true },
      });
      const limit = new Date(date.startedAt.getTime() + maxMs);
      const lastAt = last._max.recordedAt;
      const endedAt = lastAt && lastAt < limit && lastAt > date.startedAt ? lastAt : limit;
      if (await this.close(date, endedAt, null)) count++;
    }
    if (count > 0) this.logger.log(`auto-ended dates=${count}`);
    return count;
  }

  async uploadLocations(
    couple: CoupleContext,
    id: string,
    dto: UploadLocationsDto,
  ): Promise<UploadLocationsResultDto> {
    await this.limiter.consume('locationUpload', couple.userId);
    const date = await this.findInCouple(couple, id);
    const now = this.clock.now();
    const { lateUploadMinutes, maxAccuracyM, clockSkewSeconds } = DATE_CONFIG.locations;
    const open =
      date.status === DateStatus.ACTIVE ||
      (date.endedAt !== null &&
        now.getTime() <= date.endedAt.getTime() + lateUploadMinutes * MINUTE_MS);
    if (!open) throw new AppException(ErrorCode.DATE_NOT_ACTIVE);

    const skewMs = clockSkewSeconds * 1000;
    const from = date.startedAt.getTime() - skewMs;
    const until = (date.endedAt ?? now).getTime() + skewMs;
    const valid = dto.points.filter(
      (p) =>
        p.accuracy <= maxAccuracyM &&
        Math.abs(p.lat) <= 90 &&
        Math.abs(p.lng) <= 180 &&
        p.recordedAt.getTime() >= from &&
        p.recordedAt.getTime() <= until,
    );
    const { count } = valid.length
      ? await this.prisma.dateLocation.createMany({
          data: valid.map((p) => ({
            sessionId: date.id,
            userId: couple.userId,
            clientPointId: p.clientPointId,
            lat: p.lat,
            lng: p.lng,
            accuracy: p.accuracy,
            speed: p.speed ?? null,
            recordedAt: p.recordedAt,
          })),
          skipDuplicates: true,
        })
      : { count: 0 };
    // 종료 후 늦게 들어온 포인트: 요약을 잠시 뒤 다시 계산 (여러 배치가 와도 한 번)
    if (count > 0 && date.status === DateStatus.ENDED) {
      await this.queue.add(
        DateJobName.SUMMARY,
        { dateId: date.id },
        {
          jobId: `summary-late-${date.id}`,
          delay: DATE_CONFIG.summary.lateRecalcDelayMs,
          removeOnComplete: true,
          removeOnFail: true,
        },
      );
    }
    return {
      accepted: count,
      duplicated: valid.length - count,
      rejected: dto.points.length - valid.length,
    };
  }

  /** 머문 곳 이름 직접 수정. 요약을 다시 돌려도 유지된다 */
  async updateStay(
    couple: CoupleContext,
    id: string,
    stayId: string,
    dto: UpdateStayDto,
  ): Promise<StayDto> {
    await this.findInCouple(couple, id);
    const { count } = await this.prisma.dateStay.updateMany({
      where: { id: stayId, sessionId: id },
      data: { placeName: dto.placeName, nameEdited: true },
    });
    if (count === 0) throw new AppException(ErrorCode.DATE_STAY_NOT_FOUND);
    return StayDto.from(await this.prisma.dateStay.findUniqueOrThrow({ where: { id: stayId } }));
  }

  /** 커플 범위로 조회. 다른 커플의 데이트도 404 */
  async findInCouple(couple: CoupleContext, id: string): Promise<DateSession> {
    const date = await this.prisma.dateSession.findFirst({
      where: { id, coupleId: couple.coupleId },
    });
    if (!date) throw new AppException(ErrorCode.DATE_NOT_FOUND);
    return date;
  }

  private findActive(coupleId: string): Promise<DateSession | null> {
    return this.prisma.dateSession.findFirst({
      where: { coupleId, status: DateStatus.ACTIVE },
    });
  }

  /** ACTIVE → ENDED (원자적). 이미 끝났으면 null */
  private async close(
    date: DateSession,
    endedAt: Date,
    endedById: string | null,
  ): Promise<DateSession | null> {
    const durationSec = Math.max(
      0,
      Math.floor((endedAt.getTime() - date.startedAt.getTime()) / 1000),
    );
    // 종료와 수첩 빈 초안 만들기를 한 트랜잭션으로
    const closed = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.dateSession.updateMany({
        where: { id: date.id, status: DateStatus.ACTIVE },
        data: { status: DateStatus.ENDED, endedAt, endedById, durationSec },
      });
      if (count === 0) return false;
      await tx.journalEntry.create({
        data: {
          coupleId: date.coupleId,
          sessionId: date.id,
          localDate: date.localDate,
          photoOrder: [],
          createdAt: endedAt,
          updatedAt: endedAt,
        },
      });
      return true;
    });
    if (!closed) return null;
    const ended = await this.prisma.dateSession.findUniqueOrThrow({ where: { id: date.id } });
    this.realtime.emitToCouple(date.coupleId, 'date:ended', DateDto.from(ended));
    await this.queue.add(DateJobName.SUMMARY, { dateId: date.id });
    return ended;
  }
}
