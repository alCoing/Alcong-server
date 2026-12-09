import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { OnboardingState } from './dto/user.dto';

/** 온보딩 상태 계산 (명세 §4.2) */
@Injectable()
export class OnboardingService {
  constructor(private readonly prisma: PrismaService) {}

  async compute(userId: string): Promise<OnboardingState> {
    const membership = await this.prisma.coupleMember.findFirst({
      where: { userId, active: true, couple: { status: 'ACTIVE' } },
      select: { couple: { select: { startedAt: true } } },
    });
    if (!membership) return OnboardingState.NEED_COUPLE;
    if (!membership.couple.startedAt) return OnboardingState.NEED_COUPLE_INFO;
    return OnboardingState.NEED_PET;
  }
}
