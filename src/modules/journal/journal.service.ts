import { Injectable } from '@nestjs/common';
import {
  ImageStatus,
  JournalAttachment,
  JournalAttachmentKind,
  JournalEntry,
  Prisma,
  UploadPurpose,
} from '@prisma/client';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { Clock } from '../../common/time/clock';
import { dbToLocalDate, localDateToDb, monthRange } from '../../common/time/local-date';
import { JOURNAL_CONFIG, STICKERS } from '../../config/journal';
import { PrismaService } from '../../prisma/prisma.service';
import { DatesService } from '../dates/dates.service';
import { StayDto } from '../dates/dto/stay.dto';
import { DatePhotosService } from '../dates/photos/date-photos.service';
import { coverOf, orderPhotos } from '../dates/photos/photo-order';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { NotifyOnceService } from '../notifications/notify-once.service';
import { RealtimeService } from '../realtime/realtime.service';
import { Storage } from '../storage/storage';
import { StorageUrls } from '../storage/storage-urls.service';
import { UploadsService } from '../storage/uploads.service';
import {
  AttachmentPlacementDto,
  CreateAttachmentDto,
  JournalAttachmentDto,
  JournalMonthDto,
  JournalNoteDto,
  JournalPageDto,
  StickerListDto,
  UpdateJournalPageDto,
} from './dto/journal.dto';

const MONTH_PLACE_NAMES = 3;
type JournalPart = 'page' | 'note' | 'attachments';

/** 수첩 '우리들의 만남' (명세 §4.11) */
@Injectable()
export class JournalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly dates: DatesService,
    private readonly photos: DatePhotosService,
    private readonly uploads: UploadsService,
    private readonly storage: Storage,
    private readonly urls: StorageUrls,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
    private readonly once: NotifyOnceService,
  ) {}

  stickers(): StickerListDto {
    return { items: STICKERS.map((s) => ({ ...s })) };
  }

  /** 월간 수첩: 요약 + 페이지 목록(날짜 오름차순) */
  async month(couple: CoupleContext, month: string): Promise<JournalMonthDto> {
    const { from, until } = monthRange(month);
    const entries = await this.prisma.journalEntry.findMany({
      where: {
        coupleId: couple.coupleId,
        localDate: { gte: localDateToDb(from), lt: localDateToDb(until) },
      },
      include: {
        session: {
          select: {
            startedAt: true,
            distanceM: true,
            photos: {
              orderBy: [{ takenAt: 'asc' }, { id: 'asc' }],
              select: { id: true, thumbKey: true, imageStatus: true },
            },
            stays: {
              where: { placeName: { not: null } },
              orderBy: { seq: 'asc' },
              select: { placeName: true },
            },
          },
        },
        _count: { select: { notes: true } },
      },
    });
    entries.sort(
      (a, b) =>
        a.localDate.getTime() - b.localDate.getTime() ||
        a.session.startedAt.getTime() - b.session.startedAt.getTime(),
    );

    const pages = await Promise.all(
      entries.map(async (entry) => {
        const cover = coverOf(
          orderPhotos(entry.session.photos, entry.photoOrder),
          entry.coverPhotoId,
        );
        return {
          dateId: entry.sessionId,
          localDate: dbToLocalDate(entry.localDate),
          title: entry.title,
          coverThumbUrl:
            cover?.imageStatus === ImageStatus.READY ? await this.urls.get(cover.thumbKey) : null,
          placeNames: [...new Set(entry.session.stays.map((s) => s.placeName as string))].slice(
            0,
            MONTH_PLACE_NAMES,
          ),
          photoCount: entry.session.photos.length,
          noteCount: entry._count.notes,
        };
      }),
    );
    return {
      month,
      dateCount: entries.length,
      totalDistanceM: entries.reduce((sum, e) => sum + (e.session.distanceM ?? 0), 0),
      photoCount: pages.reduce((sum, p) => sum + p.photoCount, 0),
      coverThumbUrl: pages.find((p) => p.coverThumbUrl)?.coverThumbUrl ?? null,
      pages,
    };
  }

  async page(couple: CoupleContext, dateId: string): Promise<JournalPageDto> {
    const entry = await this.findEntry(couple, dateId);
    const [photos, stays, notes, attachments] = await Promise.all([
      this.prisma.datePhoto.findMany({
        where: { sessionId: dateId },
        orderBy: [{ takenAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.dateStay.findMany({ where: { sessionId: dateId }, orderBy: { seq: 'asc' } }),
      this.prisma.journalNote.findMany({
        where: { entryId: entry.id },
        orderBy: { updatedAt: 'asc' },
      }),
      this.prisma.journalAttachment.findMany({
        where: { entryId: entry.id },
        orderBy: [{ z: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);
    const ordered = orderPhotos(photos, entry.photoOrder);
    return {
      dateId,
      localDate: dbToLocalDate(entry.localDate),
      title: entry.title,
      version: entry.version,
      coverPhotoId: coverOf(ordered, entry.coverPhotoId)?.id ?? null,
      photos: await Promise.all(ordered.map((p) => this.photos.toDto(p))),
      stays: stays.map((s) => StayDto.from(s)),
      notes: notes.map((n) => ({ userId: n.userId, text: n.text, updatedAt: n.updatedAt })),
      attachments: await Promise.all(attachments.map((a) => this.toAttachmentDto(a))),
      updatedAt: entry.updatedAt,
    };
  }

  /** 제목·대표 사진·배치 수정 (낙관적 잠금) */
  async updatePage(
    couple: CoupleContext,
    dateId: string,
    dto: UpdateJournalPageDto,
  ): Promise<JournalPageDto> {
    const entry = await this.findEntry(couple, dateId);
    const photoIds = [...(dto.coverPhotoId ? [dto.coverPhotoId] : []), ...(dto.photoOrder ?? [])];
    if (photoIds.length > 0) {
      const found = await this.prisma.datePhoto.count({
        where: { sessionId: dateId, id: { in: [...new Set(photoIds)] } },
      });
      if (found !== new Set(photoIds).size) throw new AppException(ErrorCode.JOURNAL_INVALID_PHOTO);
    }

    const data: Prisma.JournalEntryUpdateManyMutationInput = {
      version: { increment: 1 },
      updatedAt: this.clock.now(),
    };
    if (dto.title !== undefined) data.title = dto.title ? dto.title : null;
    if (dto.coverPhotoId !== undefined) data.coverPhotoId = dto.coverPhotoId;
    if (dto.photoOrder !== undefined) data.photoOrder = dto.photoOrder;

    const { count } = await this.prisma.journalEntry.updateMany({
      where: { id: entry.id, version: dto.version },
      data,
    });
    if (count === 0) {
      const current = await this.prisma.journalEntry.findUnique({ where: { id: entry.id } });
      throw new AppException(ErrorCode.JOURNAL_VERSION_CONFLICT, {
        currentVersion: current?.version ?? null,
      });
    }
    this.emitUpdated(couple, dateId, 'page');
    return this.page(couple, dateId);
  }

  /** 내 한마디 쓰기. 상대에게 소켓 + 푸시(잠시 동안은 한 번만) */
  async putNote(couple: CoupleContext, dateId: string, text: string): Promise<JournalNoteDto> {
    const entry = await this.findEntry(couple, dateId);
    const now = this.clock.now();
    const note = await this.prisma.journalNote.upsert({
      where: { entryId_userId: { entryId: entry.id, userId: couple.userId } },
      create: { entryId: entry.id, userId: couple.userId, text, updatedAt: now },
      update: { text, updatedAt: now },
    });
    this.emitUpdated(couple, dateId, 'note');

    const cooldown = JOURNAL_CONFIG.notePushCooldownMinutes * 60;
    if (await this.once.claim(`journal-note:${entry.id}:${couple.userId}`, cooldown)) {
      await this.notifications.notify({
        recipientId: couple.partnerId,
        type: NotificationType.JOURNAL_UPDATED,
        coupleId: couple.coupleId,
        data: { dateId },
        deeplink: `alcong://journal/${dateId}`,
      });
    }
    return { userId: note.userId, text: note.text, updatedAt: note.updatedAt };
  }

  async deleteNote(couple: CoupleContext, dateId: string): Promise<void> {
    const entry = await this.findEntry(couple, dateId);
    const { count } = await this.prisma.journalNote.deleteMany({
      where: { entryId: entry.id, userId: couple.userId },
    });
    if (count > 0) this.emitUpdated(couple, dateId, 'note');
  }

  /** 손그림·스티커 추가. 페이지 행을 잠가 개수 제한을 동시 요청에도 지킨다 */
  async addAttachment(
    couple: CoupleContext,
    dateId: string,
    dto: CreateAttachmentDto,
  ): Promise<JournalAttachmentDto> {
    const entry = await this.findEntry(couple, dateId);
    const drawing = dto.kind === JournalAttachmentKind.DRAWING;
    const attachment = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "JournalEntry" WHERE "id" = ${entry.id} FOR UPDATE`;
      const count = await tx.journalAttachment.count({ where: { entryId: entry.id } });
      if (count >= JOURNAL_CONFIG.attachmentsMax) {
        throw new AppException(ErrorCode.JOURNAL_ATTACHMENT_LIMIT, {
          max: JOURNAL_CONFIG.attachmentsMax,
        });
      }
      if (drawing) {
        await this.uploads.claim(
          dto.imageKey as string,
          { userId: couple.userId, coupleId: couple.coupleId, purpose: UploadPurpose.DRAWING },
          tx,
        );
      }
      return tx.journalAttachment.create({
        data: {
          entryId: entry.id,
          createdById: couple.userId,
          kind: dto.kind,
          imageKey: drawing ? (dto.imageKey ?? null) : null,
          sticker: drawing ? null : (dto.sticker ?? null),
          x: dto.x,
          y: dto.y,
          rotation: dto.rotation ?? 0,
          scale: dto.scale ?? 1,
          z: dto.z ?? 0,
          createdAt: this.clock.now(),
        },
      });
    });
    this.emitUpdated(couple, dateId, 'attachments');
    return this.toAttachmentDto(attachment);
  }

  async moveAttachment(
    couple: CoupleContext,
    dateId: string,
    attachmentId: string,
    dto: AttachmentPlacementDto,
  ): Promise<JournalAttachmentDto> {
    const attachment = await this.findAttachment(couple, dateId, attachmentId);
    const updated = await this.prisma.journalAttachment.update({
      where: { id: attachment.id },
      data: { x: dto.x, y: dto.y, rotation: dto.rotation, scale: dto.scale, z: dto.z },
    });
    this.emitUpdated(couple, dateId, 'attachments');
    return this.toAttachmentDto(updated);
  }

  /** 둘 중 누구나 삭제. 손그림이면 파일도 지운다 */
  async removeAttachment(
    couple: CoupleContext,
    dateId: string,
    attachmentId: string,
  ): Promise<void> {
    const attachment = await this.findAttachment(couple, dateId, attachmentId);
    await this.prisma.$transaction([
      this.prisma.journalAttachment.delete({ where: { id: attachment.id } }),
      ...(attachment.imageKey
        ? [this.prisma.upload.deleteMany({ where: { key: attachment.imageKey } })]
        : []),
    ]);
    if (attachment.imageKey) await this.storage.delete([attachment.imageKey]);
    this.emitUpdated(couple, dateId, 'attachments');
  }

  private async findEntry(couple: CoupleContext, dateId: string): Promise<JournalEntry> {
    await this.dates.findInCouple(couple, dateId);
    const entry = await this.prisma.journalEntry.findUnique({ where: { sessionId: dateId } });
    if (!entry) throw new AppException(ErrorCode.JOURNAL_NOT_FOUND);
    return entry;
  }

  private async findAttachment(
    couple: CoupleContext,
    dateId: string,
    attachmentId: string,
  ): Promise<JournalAttachment> {
    const entry = await this.findEntry(couple, dateId);
    const attachment = await this.prisma.journalAttachment.findFirst({
      where: { id: attachmentId, entryId: entry.id },
    });
    if (!attachment) throw new AppException(ErrorCode.JOURNAL_ATTACHMENT_NOT_FOUND);
    return attachment;
  }

  private async toAttachmentDto(a: JournalAttachment): Promise<JournalAttachmentDto> {
    return {
      id: a.id,
      kind: a.kind,
      imageUrl: await this.urls.get(a.imageKey),
      sticker: a.sticker,
      x: a.x,
      y: a.y,
      rotation: a.rotation,
      scale: a.scale,
      z: a.z,
      createdById: a.createdById,
    };
  }

  private emitUpdated(couple: CoupleContext, dateId: string, part: JournalPart): void {
    this.realtime.emitToCouple(
      couple.coupleId,
      'journal:updated',
      { dateId, userId: couple.userId, part },
      couple.userId,
    );
  }
}
