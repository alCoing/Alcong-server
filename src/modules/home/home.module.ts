import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { CouplesModule } from '../couples/couples.module';
import { DrawingsModule } from '../drawings/drawings.module';
import { MoodsModule } from '../moods/moods.module';
import { TopicsModule } from '../topics/topics.module';
import { HomeController } from './home.controller';
import { HomeService } from './home.service';

@Module({
  imports: [ChatModule, CouplesModule, DrawingsModule, MoodsModule, TopicsModule],
  controllers: [HomeController],
  providers: [HomeService],
})
export class HomeModule {}
