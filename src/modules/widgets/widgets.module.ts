import { Module } from '@nestjs/common';
import { CouplesModule } from '../couples/couples.module';
import { DatesModule } from '../dates/dates.module';
import { WidgetsController } from './widgets.controller';
import { WidgetsService } from './widgets.service';

@Module({
  imports: [CouplesModule, DatesModule],
  controllers: [WidgetsController],
  providers: [WidgetsService],
})
export class WidgetsModule {}
