import { Global, Module } from '@nestjs/common';
import { DailyActionsService } from './daily-actions.service';
import { PetStateService } from './pet-state.service';

/** 펫 상태 조회·하루 집계 행. 경험치 엔진과 펫 기능이 함께 쓴다 */
@Global()
@Module({
  providers: [DailyActionsService, PetStateService],
  exports: [DailyActionsService, PetStateService],
})
export class PetCoreModule {}
