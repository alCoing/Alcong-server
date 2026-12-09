import { Module } from '@nestjs/common';
import { DrawingsModule } from '../drawings/drawings.module';
import { CanvasController } from './canvas.controller';
import { CanvasGateway } from './canvas.gateway';
import { CanvasService } from './canvas.service';

@Module({
  imports: [DrawingsModule],
  controllers: [CanvasController],
  providers: [CanvasService, CanvasGateway],
})
export class CanvasModule {}
