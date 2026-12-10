import { Injectable } from '@nestjs/common';
import { AuthProvider, User } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { PrismaService } from '../../prisma/prisma.service';
import { CouplesService } from '../couples/couples.service';
import { Storage } from '../storage/storage';
import { UploadsService } from '../storage/uploads.service';
import { NotificationPrefsDto, UpdateNotificationPrefsDto } from './dto/notification-prefs.dto';
import { UpdateMeDto } from './dto/update-me.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly couples: CouplesService,
    private readonly uploads: UploadsService,
    private readonly storage: Storage,
  ) {}

  async get(userId: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppException(ErrorCode.NOT_FOUND);
    return user;
  }

  /** 연결된 소셜 로그인 종류 */
  async providers(userId: string): Promise<AuthProvider[]> {
    const identities = await this.prisma.authIdentity.findMany({
      where: { userId },
      select: { provider: true },
    });
    return [...new Set(identities.map((i) => i.provider))];
  }

  async update(userId: string, dto: UpdateMeDto): Promise<User> {
    return this.prisma.$transaction(async (tx) => {
      if (dto.profileImageKey) {
        await this.uploads.claim(dto.profileImageKey, { userId, purpose: 'PROFILE' }, tx);
      }
      return tx.user.update({ where: { id: userId }, data: dto });
    });
  }

  async getNotificationPrefs(userId: string): Promise<NotificationPrefsDto> {
    const pref = await this.prisma.notificationPref.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
    return NotificationPrefsDto.from(pref);
  }

  async updateNotificationPrefs(
    userId: string,
    dto: UpdateNotificationPrefsDto,
  ): Promise<NotificationPrefsDto> {
    const pref = await this.prisma.notificationPref.upsert({
      where: { userId },
      create: { userId, ...dto },
      update: dto,
    });
    return NotificationPrefsDto.from(pref);
  }

  /** 회원 탈퇴: 커플 자동 해제(상대에게 알림) 후 계정과 개인 데이터 즉시 삭제(되돌릴 수 없음) */
  async deleteAccount(userId: string): Promise<void> {
    const coupleId = await this.couples.activeCoupleIdOf(userId);
    if (coupleId) await this.couples.disconnect(coupleId, 'PARTNER_DELETED', userId);

    // 사용자 개인 파일(프로필)은 즉시 삭제. 커플 파일은 커플 보관 기간 후 정리 작업이 삭제
    const personal = await this.prisma.upload.findMany({
      where: { userId, coupleId: null },
      select: { key: true },
    });
    await this.prisma.$transaction([
      this.prisma.upload.deleteMany({ where: { userId, coupleId: null } }),
      this.prisma.user.delete({ where: { id: userId } }),
    ]);
    if (personal.length > 0) await this.storage.delete(personal.map((u) => u.key));
  }
}
