import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { CouplesModule } from '../couples/couples.module';
import { MoodsModule } from '../moods/moods.module';
import { HomeController } from './home.controller';
import { HomeService } from './home.service';

@Module({
  imports: [ChatModule, CouplesModule, MoodsModule],
  controllers: [HomeController],
  providers: [HomeService],
})
export class HomeModule {}
