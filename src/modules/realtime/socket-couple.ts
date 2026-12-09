import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { findCoupleContext } from '../../common/guards/couple-member.guard';
import { PrismaService } from '../../prisma/prisma.service';

/** 소켓 이벤트용 커플 확인. 연결 중 커플 상태가 바뀔 수 있어 이벤트마다 확인한다 */
export async function requireSocketCouple(
  prisma: PrismaService,
  userId: string,
): Promise<CoupleContext> {
  const couple = await findCoupleContext(prisma, userId);
  if (!couple) throw new AppException(ErrorCode.COUPLE_NOT_FOUND);
  return couple;
}
