import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { DatePhoto, PhotoLocationSource, Prisma, UploadPurpose } from '@prisma/client';
import { Queue } from 'bullmq';
import { CoupleContext } from '../../../common/decorators/current-couple.decorator';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-code';
import { RateLimiter } from '../../../common/rate-limit/rate-limiter.service';
import { Clock } from '../../../common/time/clock';
import { DATE_CONFIG } from '../../../config/date';
import { PrismaService } from '../../../prisma/prisma.service';
import { RealtimeService } from '../../realtime/realtime.service';
import { Storage } from '../../storage/storage';
import { StorageUrls } from '../../storage/storage-urls.service';
import { UploadsService } from '../../storage/uploads.service';
import { DATE_QUEUE, DateJobData, DateJobName } from '../dates.processor';
import { DatesService } from '../dates.service';
import { CreatePhotoDto, PhotoDto } from '../dto/photo.dto';

const MINUTE_MS = 60_000;

export interface CreatePhotoResult {
  photo: PhotoDto;
  /** 새로 등록했으면 true, 같은 사진을 다시 올렸으면 false */
  created: boolean;
}

/** 데이트 사진 등록·삭제 (명세 §4.9) */
@Injectable()
export class DatePhotosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly dates: DatesService,
    private readonly uploads: UploadsService,
    private readonly storage: Storage,
    private readonly urls: StorageUrls,
    private readonly realtime: RealtimeService,
    @InjectQueue(DATE_QUEUE) private readonly queue: Queue<DateJobData>,
    private readonly limiter: RateLimiter,
  ) {}

  async create(
    couple: CoupleContext,
    dateId: string,
    dto: CreatePhotoDto,
  ): Promise<CreatePhotoResult> {
    await this.limiter.consume('datePhoto', couple.userId);
    const date = await this.dates.findInCouple(couple, dateId);
    const existing = await this.findByAsset(couple.userId, dto.clientAssetId);
    if (existing) return { photo: await this.toDto(existing), created: false };

    const margin = DATE_CONFIG.photos.rangeMarginMinutes * MINUTE_MS;
    const from = date.startedAt.getTime() - margin;
    const until = (date.endedAt ?? this.clock.now()).getTime() + margin;
    const takenAt = dto.takenAt.getTime();
    if (takenAt < from || takenAt > until) {
      throw new AppException(ErrorCode.PHOTO_OUT_OF_DATE_RANGE);
    }

    const location =
      dto.lat !== undefined && dto.lng !== undefined
        ? { lat: dto.lat, lng: dto.lng, locationSource: PhotoLocationSource.EXIF }
        : await this.locateByRoute(date.id, couple.userId, dto.takenAt);

    let photo: DatePhoto;
    try {
      photo = await this.prisma.$transaction(async (tx) => {
        await this.uploads.claim(
          dto.key,
          { userId: couple.userId, coupleId: couple.coupleId, purpose: UploadPurpose.DATE_PHOTO },
          tx,
        );
        return tx.datePhoto.create({
          data: {
            sessionId: date.id,
            coupleId: couple.coupleId,
            uploaderId: couple.userId,
            clientAssetId: dto.clientAssetId,
            originalKey: dto.key,
            takenAt: dto.takenAt,
            width: dto.width ?? null,
            height: dto.height ?? null,
            createdAt: this.clock.now(),
            ...location,
          },
        });
      });
    } catch (e) {
      // 같은 사진을 동시에 두 번 올림
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const again = await this.findByAsset(couple.userId, dto.clientAssetId);
        if (again) return { photo: await this.toDto(again), created: false };
      }
      throw e;
    }

    await this.queue.add(
      DateJobName.PHOTO_IMAGE,
      { photoId: photo.id },
      {
        attempts: DATE_CONFIG.photos.attempts,
        backoff: { type: 'exponential', delay: DATE_CONFIG.photos.retryDelayMs },
      },
    );
    this.realtime.emitToCouple(
      couple.coupleId,
      'date:photos_added',
      { dateId: date.id, photoIds: [photo.id] },
      couple.userId,
    );
    return { photo: await this.toDto(photo), created: true };
  }

  /** 올린 사람만 삭제. 원본·썸네일·표시용 파일도 지운다 */
  async remove(couple: CoupleContext, dateId: string, photoId: string): Promise<void> {
    await this.dates.findInCouple(couple, dateId);
    const photo = await this.prisma.datePhoto.findFirst({
      where: { id: photoId, sessionId: dateId },
    });
    if (!photo) throw new AppException(ErrorCode.DATE_PHOTO_NOT_FOUND);
    if (photo.uploaderId !== couple.userId) throw new AppException(ErrorCode.FORBIDDEN);

    await this.prisma.$transaction([
      this.prisma.datePhoto.delete({ where: { id: photo.id } }),
      this.prisma.upload.deleteMany({ where: { key: photo.originalKey } }),
    ]);
    await this.storage.delete(photoKeys(photo));
  }

  async toDto(photo: DatePhoto): Promise<PhotoDto> {
    return {
      id: photo.id,
      dateId: photo.sessionId,
      uploaderId: photo.uploaderId,
      takenAt: photo.takenAt,
      lat: photo.lat,
      lng: photo.lng,
      locationSource: photo.locationSource,
      width: photo.width,
      height: photo.height,
      imageStatus: photo.imageStatus,
      thumbUrl: await this.urls.get(photo.thumbKey),
      displayUrl: await this.urls.get(photo.displayKey),
    };
  }

  private findByAsset(uploaderId: string, clientAssetId: string): Promise<DatePhoto | null> {
    return this.prisma.datePhoto.findUnique({
      where: { uploaderId_clientAssetId: { uploaderId, clientAssetId } },
    });
  }

  /**
   * EXIF 위치가 없으면 촬영 시각에 가장 가까운 내 트랙 포인트(없으면 상대 트랙)로 추정.
   * 가장 가까운 포인트도 기준 시간보다 멀면 위치 없음.
   */
  private async locateByRoute(
    sessionId: string,
    userId: string,
    takenAt: Date,
  ): Promise<{ lat: number | null; lng: number | null; locationSource: PhotoLocationSource }> {
    const mine = await this.nearestPoint({ sessionId, userId }, takenAt);
    const nearest =
      mine ?? (await this.nearestPoint({ sessionId, userId: { not: userId } }, takenAt));
    const maxGap = DATE_CONFIG.photos.routeMatchMinutes * MINUTE_MS;
    if (!nearest || Math.abs(nearest.recordedAt.getTime() - takenAt.getTime()) > maxGap) {
      return { lat: null, lng: null, locationSource: PhotoLocationSource.NONE };
    }
    return { lat: nearest.lat, lng: nearest.lng, locationSource: PhotoLocationSource.ROUTE };
  }

  private async nearestPoint(where: Prisma.DateLocationWhereInput, at: Date) {
    const select = { lat: true, lng: true, recordedAt: true };
    const [before, after] = await Promise.all([
      this.prisma.dateLocation.findFirst({
        where: { ...where, recordedAt: { lte: at } },
        orderBy: { recordedAt: 'desc' },
        select,
      }),
      this.prisma.dateLocation.findFirst({
        where: { ...where, recordedAt: { gt: at } },
        orderBy: { recordedAt: 'asc' },
        select,
      }),
    ]);
    if (!before || !after) return before ?? after;
    return at.getTime() - before.recordedAt.getTime() <= after.recordedAt.getTime() - at.getTime()
      ? before
      : after;
  }
}

/** 사진 하나에 딸린 파일 키 전부 */
export function photoKeys(
  photo: Pick<DatePhoto, 'originalKey' | 'thumbKey' | 'displayKey'>,
): string[] {
  return [photo.originalKey, photo.thumbKey, photo.displayKey].filter(
    (k): k is string => k !== null,
  );
}
