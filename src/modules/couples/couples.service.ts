import { Injectable } from '@nestjs/common';
import { Couple, CoupleMember, Prisma, User } from '@prisma/client';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { Clock } from '../../common/time/clock';
import { dbToLocalDate, localDateToDb, toLocalDate } from '../../common/time/local-date';
import { COUPLE_CONFIG } from '../../config/couple';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeService } from '../realtime/realtime.service';
import { StorageUrls } from '../storage/storage-urls.service';
import { UploadsService } from '../storage/uploads.service';
import { effectiveStreak } from '../topics/topic-rules';
import { dayCount, nextAnniversary } from './anniversary';
import { CoupleDto, CoupleSummaryDto, PartnerDeviceDto, UpdateCoupleDto } from './dto/couple.dto';

type CoupleWithMembers = Couple & { members: (CoupleMember & { user: User })[] };

export type DisconnectReason = 'DISCONNECTED' | 'PARTNER_DELETED';

const DAY_MS = 86_400_000;

@Injectable()
export class CouplesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly realtime: RealtimeService,
    private readonly urls: StorageUrls,
    private readonly uploads: UploadsService,
    private readonly notifications: NotificationsService,
  ) {}

  async get(couple: CoupleContext): Promise<CoupleDto> {
    return this.toDto(await this.load(couple.coupleId), couple.userId);
  }

  /** 상대 표시 이름: 내가 정한 애칭, 없으면 상대 프로필 이름 */
  async partnerDisplayName(coupleId: string, viewerId: string): Promise<string> {
    const members = await this.prisma.coupleMember.findMany({
      where: { coupleId },
      include: { user: { select: { name: true } } },
    });
    const me = members.find((m) => m.userId === viewerId);
    const partner = members.find((m) => m.userId !== viewerId);
    return me?.nicknameForPartner || partner?.user.name || '';
  }

  async update(couple: CoupleContext, dto: UpdateCoupleDto): Promise<CoupleDto> {
    const data: Prisma.CoupleUpdateInput = {};
    const changed: Record<string, unknown> = {};
    if (dto.startedAt !== undefined) {
      const today = toLocalDate(this.clock.now(), couple.timezone);
      if (dto.startedAt > today || Number.isNaN(Date.parse(dto.startedAt))) {
        throw new AppException(ErrorCode.INVALID_START_DATE, { today });
      }
      data.startedAt = localDateToDb(dto.startedAt);
      changed.startedAt = dto.startedAt;
    }
    if (dto.photoKey !== undefined) {
      data.photoKey = dto.photoKey;
      changed.photoKey = dto.photoKey;
      changed.photoUrl = await this.urls.get(dto.photoKey);
    }
    // 동시 수정은 마지막 값 우선
    await this.prisma.$transaction(async (tx) => {
      if (dto.photoKey) {
        await this.uploads.claim(
          dto.photoKey,
          { userId: couple.userId, coupleId: couple.coupleId, purpose: 'COUPLE_PHOTO' },
          tx,
        );
      }
      await tx.couple.update({ where: { id: couple.coupleId }, data });
    });
    if (Object.keys(changed).length > 0) {
      this.realtime.emitToCouple(couple.coupleId, 'couple:updated', changed);
    }
    return this.get(couple);
  }

  async setNickname(couple: CoupleContext, nickname: string): Promise<CoupleDto> {
    await this.prisma.coupleMember.update({
      where: { coupleId_userId: { coupleId: couple.coupleId, userId: couple.userId } },
      data: { nicknameForPartner: nickname.trim() || null },
    });
    return this.get(couple);
  }

  async partnerDevice(couple: CoupleContext): Promise<PartnerDeviceDto> {
    const device = await this.prisma.device.findFirst({
      where: { userId: couple.partnerId, active: true },
      orderBy: { lastSeenAt: 'desc' },
    });
    if (!device) throw new AppException(ErrorCode.NOT_FOUND);
    return {
      platform: device.platform,
      screenWidth: device.screenWidth,
      screenHeight: device.screenHeight,
    };
  }

  /** 연결 해제: 둘 다 접근 불가, 데이터는 보관 기간 후 삭제. actor 의 상대에게 알림 */
  async disconnect(coupleId: string, reason: DisconnectReason, actorId: string): Promise<void> {
    const now = this.clock.now();
    const purgeAfter = new Date(now.getTime() + COUPLE_CONFIG.disconnectRetentionDays * DAY_MS);
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.couple.updateMany({
        where: { id: coupleId, status: 'ACTIVE' },
        data: { status: 'DISCONNECTED', disconnectedAt: now, purgeAfter },
      });
      await tx.coupleMember.updateMany({ where: { coupleId }, data: { active: false } });
      return result.count > 0;
    });
    if (!updated) return;
    this.realtime.emitToCouple(coupleId, 'couple:disconnected', { coupleId, reason });
    this.realtime.leaveCouple(coupleId);

    const partner = await this.prisma.coupleMember.findFirst({
      where: { coupleId, userId: { not: actorId } },
      select: { userId: true },
    });
    if (partner) {
      await this.notifications.notify({
        recipientId: partner.userId,
        type:
          reason === 'PARTNER_DELETED'
            ? NotificationType.PARTNER_DELETED
            : NotificationType.COUPLE_DISCONNECTED,
      });
    }
  }

  async activeCoupleIdOf(userId: string): Promise<string | null> {
    const membership = await this.prisma.coupleMember.findFirst({
      where: { userId, active: true },
      select: { coupleId: true },
    });
    return membership?.coupleId ?? null;
  }

  /** /me 에 넣을 커플 요약 */
  async summaryFor(userId: string): Promise<CoupleSummaryDto | null> {
    const coupleId = await this.activeCoupleIdOf(userId);
    if (!coupleId) return null;
    const dto = await this.toDto(await this.load(coupleId), userId);
    return {
      id: dto.id,
      partnerId: dto.partner.id,
      partnerDisplayName: dto.partner.displayName,
      dayCount: dto.dayCount,
    };
  }

  async load(coupleId: string): Promise<CoupleWithMembers> {
    const couple = await this.prisma.couple.findUnique({
      where: { id: coupleId },
      include: { members: { include: { user: true } } },
    });
    if (!couple) throw new AppException(ErrorCode.COUPLE_NOT_FOUND);
    return couple;
  }

  async toDto(couple: CoupleWithMembers, viewerId: string): Promise<CoupleDto> {
    const me = couple.members.find((m) => m.userId === viewerId);
    const partner = couple.members.find((m) => m.userId !== viewerId);
    if (!me || !partner) throw new AppException(ErrorCode.COUPLE_NOT_FOUND);

    const today = toLocalDate(this.clock.now(), couple.timezone);
    const startedAt = couple.startedAt ? dbToLocalDate(couple.startedAt) : null;
    return {
      id: couple.id,
      partner: {
        id: partner.userId,
        name: partner.user.name,
        displayName: me.nicknameForPartner || partner.user.name,
        profileImageKey: partner.user.profileImageKey,
        profileImageUrl: await this.urls.get(partner.user.profileImageKey),
      },
      nicknameForPartner: me.nicknameForPartner,
      startedAt,
      dayCount: startedAt ? dayCount(startedAt, today) : null,
      nextAnniversary: startedAt ? nextAnniversary(startedAt, today) : null,
      photoKey: couple.photoKey,
      photoUrl: await this.urls.get(couple.photoKey),
      streak: effectiveStreak(
        couple.lastStreakDate ? dbToLocalDate(couple.lastStreakDate) : null,
        couple.streak,
        today,
      ),
      timezone: couple.timezone,
      createdAt: couple.createdAt,
    };
  }
}
