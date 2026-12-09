import { createHmac, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { Clock } from '../../common/time/clock';
import { parseDuration } from '../../common/time/duration';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../prisma/prisma.service';

type Tx = Prisma.TransactionClient;

/**
 * Refresh token: 불투명 랜덤 문자열. DB 에는 HMAC 해시만 저장한다.
 * 사용할 때마다 회전하고, 이미 회전된 토큰이 다시 오면 재사용으로 보고 사용자 전체 세션을 폐기한다.
 */
@Injectable()
export class RefreshTokenService {
  private readonly ttlMs: number;
  private readonly secret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    config: AppConfigService,
  ) {
    this.ttlMs = parseDuration(config.get('JWT_REFRESH_TTL'));
    this.secret = config.get('JWT_REFRESH_SECRET');
  }

  async issue(userId: string, deviceId: string, tx: Tx = this.prisma): Promise<string> {
    const { token } = await this.create(userId, deviceId, tx);
    return token;
  }

  /** 회전: 기존 토큰 폐기 + 새 토큰 발급 */
  async rotate(token: string): Promise<{ userId: string; deviceId: string; token: string }> {
    const now = this.clock.now();
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: this.hash(token) },
    });
    if (!stored || !stored.deviceId) throw new AppException(ErrorCode.INVALID_REFRESH_TOKEN);
    if (stored.revokedAt) {
      await this.revokeAllForUser(stored.userId);
      throw new AppException(ErrorCode.REFRESH_TOKEN_REUSED);
    }
    if (stored.expiresAt <= now) throw new AppException(ErrorCode.INVALID_REFRESH_TOKEN);

    const deviceId = stored.deviceId;
    const result = await this.prisma.$transaction(async (tx) => {
      // 동시에 같은 토큰으로 두 번 회전하는 경우 한쪽만 성공
      const revoked = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: now },
      });
      if (revoked.count === 0) return null;
      const next = await this.create(stored.userId, deviceId, tx);
      await tx.refreshToken.update({ where: { id: stored.id }, data: { replacedBy: next.id } });
      return next.token;
    });
    if (!result) {
      await this.revokeAllForUser(stored.userId);
      throw new AppException(ErrorCode.REFRESH_TOKEN_REUSED);
    }
    return { userId: stored.userId, deviceId, token: result };
  }

  async revokeDevice(deviceId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { deviceId, revokedAt: null },
      data: { revokedAt: this.clock.now() },
    });
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: this.clock.now() },
    });
  }

  private async create(
    userId: string,
    deviceId: string,
    tx: Tx,
  ): Promise<{ id: string; token: string }> {
    const token = randomBytes(48).toString('base64url');
    const row = await tx.refreshToken.create({
      data: {
        userId,
        deviceId,
        tokenHash: this.hash(token),
        expiresAt: new Date(this.clock.now().getTime() + this.ttlMs),
      },
    });
    return { id: row.id, token };
  }

  private hash(token: string): string {
    return createHmac('sha256', this.secret).update(token).digest('hex');
  }
}
