import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { Clock } from '../../common/time/clock';
import { parseDuration } from '../../common/time/duration';
import { AppConfigService } from '../../config/app-config.service';

interface AccessPayload {
  sub: string;
  did: string;
  iat: number;
  exp: number;
}

/** Access token(JWT) 발급·검증. HTTP 가드와 소켓 인증이 함께 쓴다 */
@Injectable()
export class AccessTokenService {
  private readonly ttlMs: number;

  constructor(
    private readonly jwt: JwtService,
    private readonly clock: Clock,
    config: AppConfigService,
  ) {
    this.ttlMs = parseDuration(config.get('JWT_ACCESS_TTL'));
  }

  sign(user: AuthUser): { token: string; expiresAt: Date } {
    const nowSec = Math.floor(this.clock.now().getTime() / 1000);
    const exp = nowSec + Math.floor(this.ttlMs / 1000);
    const payload: AccessPayload = { sub: user.userId, did: user.deviceId, iat: nowSec, exp };
    return { token: this.jwt.sign(payload), expiresAt: new Date(exp * 1000) };
  }

  verify(token: string): AuthUser {
    try {
      const payload = this.jwt.verify<AccessPayload>(token, { ignoreExpiration: true });
      if (payload.exp * 1000 <= this.clock.now().getTime()) throw new Error('expired');
      return { userId: payload.sub, deviceId: payload.did };
    } catch {
      throw new AppException(ErrorCode.UNAUTHORIZED);
    }
  }
}
