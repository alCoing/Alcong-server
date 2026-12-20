import { Injectable } from '@nestjs/common';
import { ImageStatus, Prisma } from '@prisma/client';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { DEFAULT_PAGE_LIMIT } from '../../common/pagination/cursor-page';
import { localDateToDb, monthRange, dbToLocalDate } from '../../common/time/local-date';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { Storage } from '../storage/storage';
import { StorageUrls } from '../storage/storage-urls.service';
import { DatesService } from './dates.service';
import {
  DateDetailDto,
  DateListItemDto,
  DatePageDto,
  ListDatesQueryDto,
  TimelineItemType,
} from './dto/date-record.dto';
import { DateDto } from './dto/date.dto';
import { StayDto } from './dto/stay.dto';
import { DatePhotosService, photoKeys } from './photos/date-photos.service';
import { coverOf, orderPhotos } from './photos/photo-order';

const LIST_PLACE_NAMES = 3;

/** 데이트 기록 조회·삭제 (명세 §4.10) */
@Injectable()
export class DateRecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dates: DatesService,
    private readonly photos: DatePhotosService,
    private readonly urls: StorageUrls,
    private readonly storage: Storage,
    private readonly realtime: RealtimeService,
  ) {}

  /** 최신순 목록. month 는 커플 시간대 기준 localDate 의 월 */
  async list(couple: CoupleContext, query: ListDatesQueryDto): Promise<DatePageDto> {
    const limit = query.limit ?? DEFAULT_PAGE_LIMIT;
    const where: Prisma.DateSessionWhereInput = { coupleId: couple.coupleId };
    if (query.month) {
      const { from, until } = monthRange(query.month);
      where.localDate = { gte: localDateToDb(from), lt: localDateToDb(until) };
    }
    if (query.cursor) {
      const after = await this.dates.findInCouple(couple, query.cursor);
      where.OR = [
        { startedAt: { lt: after.startedAt } },
        { startedAt: after.startedAt, id: { lt: after.id } },
      ];
    }
    const rows = await this.items(where, limit + 1);
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
  }

  /** 최신순 목록 항목 (홈·위젯에서도 사용) */
  async items(where: Prisma.DateSessionWhereInput, take: number): Promise<DateListItemDto[]> {
    const rows = await this.prisma.dateSession.findMany({
      where,
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take,
      include: {
        stays: {
          where: { placeName: { not: null } },
          orderBy: { seq: 'asc' },
          select: { placeName: true },
        },
        photos: {
          orderBy: [{ takenAt: 'asc' }, { id: 'asc' }],
          select: { id: true, thumbKey: true, imageStatus: true },
        },
        journal: { select: { coverPhotoId: true, photoOrder: true } },
        _count: { select: { photos: true } },
      },
    });
    return Promise.all(
      rows.map(async (row): Promise<DateListItemDto> => ({
        id: row.id,
        status: row.status,
        localDate: dbToLocalDate(row.localDate),
        startedAt: row.startedAt,
        endedAt: row.endedAt,
        summaryStatus: row.summaryStatus,
        distanceM: row.distanceM,
        durationSec: row.durationSec,
        photoCount: row._count.photos,
        coverThumbUrl: await this.coverThumbUrl(row.photos, row.journal),
        placeNames: [...new Set(row.stays.map((s) => s.placeName as string))].slice(
          0,
          LIST_PLACE_NAMES,
        ),
      })),
    );
  }

  /** 수첩 대표 사진(없으면 배치 첫 사진)의 썸네일. 아직 썸네일이 없으면 null */
  private async coverThumbUrl(
    photos: Array<{ id: string; thumbKey: string | null; imageStatus: ImageStatus }>,
    journal: { coverPhotoId: string | null; photoOrder: string[] } | null,
  ): Promise<string | null> {
    const cover = coverOf(
      orderPhotos(photos, journal?.photoOrder ?? []),
      journal?.coverPhotoId ?? null,
    );
    return cover?.imageStatus === ImageStatus.READY ? this.urls.get(cover.thumbKey) : null;
  }

  /** 지도 화면 한 번에: 요약, 경로, 머문 곳, 사진, 타임라인 */
  async detail(couple: CoupleContext, id: string): Promise<DateDetailDto> {
    const date = await this.dates.findInCouple(couple, id);
    const [stays, photos] = await Promise.all([
      this.prisma.dateStay.findMany({ where: { sessionId: id }, orderBy: { seq: 'asc' } }),
      this.prisma.datePhoto.findMany({
        where: { sessionId: id },
        orderBy: [{ takenAt: 'asc' }, { id: 'asc' }],
      }),
    ]);
    const timeline = [
      ...stays.map((s) => ({ type: TimelineItemType.STAY, id: s.id, at: s.arrivedAt })),
      ...photos.map((p) => ({ type: TimelineItemType.PHOTO, id: p.id, at: p.takenAt })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime());
    return {
      ...DateDto.from(date),
      route: Array.isArray(date.route) ? (date.route as number[][]) : [],
      stays: stays.map((s) => StayDto.from(s)),
      photos: await Promise.all(photos.map((p) => this.photos.toDto(p))),
      timeline,
    };
  }

  /** 둘 중 누구나 삭제. 경로·머문 곳·사진과 파일까지 지우고 상대에게 date:deleted */
  async remove(couple: CoupleContext, id: string): Promise<void> {
    await this.dates.findInCouple(couple, id);
    const [photos, drawings] = await Promise.all([
      this.prisma.datePhoto.findMany({
        where: { sessionId: id },
        select: { originalKey: true, thumbKey: true, displayKey: true },
      }),
      this.prisma.journalAttachment.findMany({
        where: { entry: { sessionId: id }, imageKey: { not: null } },
        select: { imageKey: true },
      }),
    ]);
    const drawingKeys = drawings.map((d) => d.imageKey as string);
    const uploadKeys = [...photos.map((p) => p.originalKey), ...drawingKeys];
    await this.prisma.$transaction([
      this.prisma.dateSession.delete({ where: { id } }),
      this.prisma.upload.deleteMany({ where: { key: { in: uploadKeys } } }),
    ]);
    const keys = [...photos.flatMap(photoKeys), ...drawingKeys];
    if (keys.length > 0) await this.storage.delete(keys);
    this.realtime.emitToCouple(couple.coupleId, 'date:deleted', { dateId: id }, couple.userId);
  }
}
