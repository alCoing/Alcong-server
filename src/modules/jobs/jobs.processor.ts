import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { CleanupService } from './cleanup.service';
import { SchedulerService } from './scheduler.service';

export const SCHEDULER_QUEUE = 'scheduler';

export enum JobName {
  TICK = 'tick',
  PET_HUNGER = 'pet-hunger',
  CLEANUP_HOURLY = 'cleanup-hourly',
  CLEANUP_DAILY = 'cleanup-daily',
}

@Processor(SCHEDULER_QUEUE)
export class JobsProcessor extends WorkerHost {
  constructor(
    private readonly scheduler: SchedulerService,
    private readonly cleanup: CleanupService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    switch (job.name as JobName) {
      case JobName.TICK:
        return this.scheduler.tick();
      case JobName.PET_HUNGER:
        return this.scheduler.checkPetHunger();
      case JobName.CLEANUP_HOURLY:
        return this.cleanup.hourly();
      case JobName.CLEANUP_DAILY:
        return this.cleanup.daily();
    }
  }
}
