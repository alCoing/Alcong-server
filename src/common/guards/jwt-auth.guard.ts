import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccessTokenService } from '../../modules/auth/access-token.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthenticatedRequest } from '../decorators/current-user.decorator';
import { IS_PUBLIC } from '../decorators/public.decorator';
import { AppException } from '../errors/app.exception';
import { ErrorCode } from '../errors/error-code';

/** 전역 가드. @Public() 이 아니면 Bearer access token 필수 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: AccessTokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new AppException(ErrorCode.UNAUTHORIZED);
    const user = this.tokens.verify(header.slice('Bearer '.length));

    // 탈퇴한 사용자의 남은 access token 차단
    const exists = await this.prisma.user.count({ where: { id: user.userId } });
    if (!exists) throw new AppException(ErrorCode.UNAUTHORIZED);

    req.user = user;
    return true;
  }
}
