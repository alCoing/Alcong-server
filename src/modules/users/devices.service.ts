import { Injectable } from '@nestjs/common';
import { Device, Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { Clock } from '../../common/time/clock';
import { PrismaService } from '../../prisma/prisma.service';
import { DeviceInfoDto, DeviceUpdateDto } from './dto/device-info.dto';

type Tx = Prisma.TransactionClient;

@Injectable()
export class DevicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  /** 로그인할 때마다 기기 1개를 만든다 */
  async register(userId: string, info: DeviceInfoDto, tx: Tx = this.prisma): Promise<Device> {
    const device = await tx.device.create({
      data: { userId, ...info, lastSeenAt: this.clock.now() },
    });
    await this.releasePushToken(device.id, info.pushToken, tx);
    return device;
  }

  async updateCurrent(userId: string, deviceId: string, dto: DeviceUpdateDto): Promise<Device> {
    const device = await this.prisma.device.findFirst({ where: { id: deviceId, userId } });
    if (!device) throw new AppException(ErrorCode.NOT_FOUND);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.device.update({
        where: { id: deviceId },
        data: { ...dto, active: true, lastSeenAt: this.clock.now() },
      });
      await this.releasePushToken(deviceId, dto.pushToken, tx);
      return updated;
    });
  }

  async deactivate(deviceId: string): Promise<void> {
    await this.prisma.device.updateMany({ where: { id: deviceId }, data: { active: false } });
  }

  /** 같은 푸시 토큰은 가장 최근 기기 한 곳에만 남긴다(기기 재사용·계정 전환) */
  private async releasePushToken(deviceId: string, pushToken: string | undefined, tx: Tx) {
    if (!pushToken) return;
    await tx.device.updateMany({
      where: { pushToken, id: { not: deviceId } },
      data: { pushToken: null },
    });
  }
}
