import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthenticatedRequest } from './current-user.decorator';

/** CoupleMemberGuard 가 확인한 요청자의 활성 커플 */
export interface CoupleContext {
  coupleId: string;
  userId: string;
  partnerId: string;
  timezone: string;
}

export type CoupleRequest = AuthenticatedRequest & { couple: CoupleContext };

export const CurrentCouple = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): CoupleContext =>
    ctx.switchToHttp().getRequest<CoupleRequest>().couple,
);
