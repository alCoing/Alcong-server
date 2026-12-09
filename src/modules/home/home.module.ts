import { Module } from '@nestjs/common';
import { CouplesModule } from '../couples/couples.module';
import { DrawingsModule } from '../drawings/drawings.module';
import { HomeController } from './home.controller';
import { HomeService } from './home.service';

@Module({
  imports: [CouplesModule, DrawingsModule],
  controllers: [HomeController],
  providers: [HomeService],
})
export class HomeModule {}
