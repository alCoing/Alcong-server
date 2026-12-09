import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CoupleContext, CoupleRequest } from '../decorators/current-couple.decorator';
import { AppException } from '../errors/app.exception';
import { ErrorCode } from '../errors/error-code';

/** 사용자의 활성 커플(상대가 있는). 없으면 null */
export async function findCoupleContext(
  prisma: PrismaService,
  userId: string,
): Promise<CoupleContext | null> {
  const membership = await prisma.coupleMember.findFirst({
    where: { userId, active: true, couple: { status: 'ACTIVE' } },
    include: {
      couple: {
        select: {
          timezone: true,
          members: { where: { active: true }, select: { userId: true } },
        },
      },
    },
  });
  const partnerId = membership?.couple.members.find((m) => m.userId !== userId)?.userId;
  if (!membership || !partnerId) return null;
  return {
    coupleId: membership.coupleId,
    userId,
    partnerId,
    timezone: membership.couple.timezone,
  };
}

/**
 * 요청자가 활성 커플의 구성원인지 확인하고 커플 정보를 요청에 붙인다.
 * 커플이 없으면 404. 리소스 ID 로 조회하는 서비스는 반드시 couple.coupleId 로 범위를 좁혀
 * 다른 커플의 리소스도 404 가 되게 한다.
 */
@Injectable()
export class CoupleMemberGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<CoupleRequest>();
    const couple = await findCoupleContext(this.prisma, req.user.userId);
    if (!couple) throw new AppException(ErrorCode.COUPLE_NOT_FOUND);
    req.couple = couple;
    return true;
  }
}
