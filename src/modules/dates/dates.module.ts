import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { DATE_CONFIG } from '../../config/date';
import { GeocodingModule } from '../geocoding/geocoding.module';
import { DateRecordsService } from './date-records.service';
import { DatesController } from './dates.controller';
import { DatesService } from './dates.service';
import { DATE_QUEUE, DatesProcessor } from './dates.processor';
import { DatePhotosService } from './photos/date-photos.service';
import { PhotoImageService } from './photos/photo-image.service';
import { DateSummaryService } from './summary/date-summary.service';

@Module({
  imports: [
    BullModule.registerQueue({
      name: DATE_QUEUE,
      defaultJobOptions: {
        attempts: DATE_CONFIG.summary.attempts,
        backoff: { type: 'exponential', delay: DATE_CONFIG.summary.retryDelayMs },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    }),
    GeocodingModule,
  ],
  controllers: [DatesController],
  providers: [
    DatesService,
    DateSummaryService,
    DatePhotosService,
    DateRecordsService,
    PhotoImageService,
    DatesProcessor,
  ],
  exports: [DatesService, DateSummaryService, DatePhotosService, DateRecordsService],
})
export class DatesModule {}
