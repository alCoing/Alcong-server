import { Module } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import { PetsController } from './pets.controller';
import { FrameSource, PetsService } from './pets.service';
import { SPECIES_STRATEGY, SpeciesStrategy } from './species/species-strategy';
import { STRATEGIES } from './species/strategies';

/** 주제 기능 전까지 액자는 비어 있다 */
class EmptyFrameSource extends FrameSource {
  async recent(): Promise<[]> {
    return [];
  }
}

@Module({
  controllers: [PetsController],
  providers: [
    PetsService,
    {
      provide: SPECIES_STRATEGY,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): SpeciesStrategy =>
        new STRATEGIES[config.get('PET_SPECIES_STRATEGY')](),
    },
    { provide: FrameSource, useClass: EmptyFrameSource },
  ],
})
export class PetsModule {}
