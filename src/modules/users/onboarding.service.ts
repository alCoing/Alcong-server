import { Injectable } from '@nestjs/common';
import { OnboardingState } from './dto/user.dto';

/** 온보딩 상태 계산 (명세 §4.2) */
@Injectable()
export class OnboardingService {
  async compute(_userId: string): Promise<OnboardingState> {
    return OnboardingState.NEED_COUPLE;
  }
}
