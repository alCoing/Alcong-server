import { Module } from '@nestjs/common';
import { CouplesModule } from '../couples/couples.module';
import { DevicesService } from './devices.service';
import { OnboardingService } from './onboarding.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [CouplesModule],
  controllers: [UsersController],
  providers: [UsersService, DevicesService, OnboardingService],
  exports: [UsersService, DevicesService, OnboardingService],
})
export class UsersModule {}
