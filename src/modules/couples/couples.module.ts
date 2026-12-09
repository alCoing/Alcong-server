import { Module } from '@nestjs/common';
import { CouplesController } from './couples.controller';
import { CouplesService } from './couples.service';
import { InviteAttemptsService } from './invite-attempts.service';
import { InviteCodesService } from './invite-codes.service';

@Module({
  controllers: [CouplesController],
  providers: [CouplesService, InviteCodesService, InviteAttemptsService],
  exports: [CouplesService],
})
export class CouplesModule {}
