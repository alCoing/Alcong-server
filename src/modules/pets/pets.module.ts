import { Module } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import { TopicsModule } from '../topics/topics.module';
import { TopicsService } from '../topics/topics.service';
import { PetsController } from './pets.controller';
import { FrameSource, PetsService } from './pets.service';
import { SPECIES_STRATEGY, SpeciesStrategy } from './species/species-strategy';
import { STRATEGIES } from './species/strategies';

@Module({
  imports: [TopicsModule],
  controllers: [PetsController],
  providers: [
    PetsService,
    {
      provide: SPECIES_STRATEGY,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): SpeciesStrategy =>
        new STRATEGIES[config.get('PET_SPECIES_STRATEGY')](),
    },
    {
      provide: FrameSource,
      inject: [TopicsService],
      useFactory: (topics: TopicsService): FrameSource => ({
        recent: (coupleId, limit) => topics.recentFrames(coupleId, limit),
      }),
    },
  ],
})
export class PetsModule {}
