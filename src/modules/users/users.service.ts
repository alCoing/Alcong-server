import { Injectable } from '@nestjs/common';
import { User } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { PrismaService } from '../../prisma/prisma.service';
import { CouplesService } from '../couples/couples.service';
import { NotificationPrefsDto, UpdateNotificationPrefsDto } from './dto/notification-prefs.dto';
import { UpdateMeDto } from './dto/update-me.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly couples: CouplesService,
  ) {}

  async get(userId: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppException(ErrorCode.NOT_FOUND);
    return user;
  }

  async update(userId: string, dto: UpdateMeDto): Promise<User> {
    return this.prisma.user.update({ where: { id: userId }, data: dto });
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
    if (coupleId) await this.couples.disconnect(coupleId, 'PARTNER_DELETED');
    await this.prisma.user.delete({ where: { id: userId } });
  }
}
