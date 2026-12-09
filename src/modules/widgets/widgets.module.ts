import { Module } from '@nestjs/common';
import { CouplesModule } from '../couples/couples.module';
import { DrawingsModule } from '../drawings/drawings.module';
import { TopicsModule } from '../topics/topics.module';
import { WidgetsController } from './widgets.controller';
import { WidgetsService } from './widgets.service';

@Module({
  imports: [CouplesModule, DrawingsModule, TopicsModule],
  controllers: [WidgetsController],
  providers: [WidgetsService],
})
export class WidgetsModule {}
