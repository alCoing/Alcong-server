import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { RATE_LIMITS, RateLimitName } from '../../config/rate-limit';
import { AuthUser } from '../decorators/current-user.decorator';
import { RateLimiter } from './rate-limiter.service';

const RATE_LIMIT = 'rateLimit';

/** 라우트에 레이트 리밋 적용. RateLimitGuard 와 함께 쓴다 */
export const RateLimit = (name: RateLimitName): MethodDecorator => SetMetadata(RATE_LIMIT, name);

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimiter,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const name = this.reflector.get<RateLimitName | undefined>(RATE_LIMIT, context.getHandler());
    if (!name) return true;
    const req = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const subject = RATE_LIMITS[name].by === 'user' ? req.user?.userId : req.ip;
    await this.limiter.consume(name, subject ?? 'unknown');
    return true;
  }
}
