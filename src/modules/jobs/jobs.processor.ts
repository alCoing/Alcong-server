import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { SchedulerService } from './scheduler.service';

export const SCHEDULER_QUEUE = 'scheduler';

export enum JobName {
  TICK = 'tick',
  PET_HUNGER = 'pet-hunger',
}

@Processor(SCHEDULER_QUEUE)
export class JobsProcessor extends WorkerHost {
  constructor(private readonly scheduler: SchedulerService) {
    super();
  }

  async process(job: Job): Promise<void> {
    switch (job.name as JobName) {
      case JobName.TICK:
        return this.scheduler.tick();
      case JobName.PET_HUNGER:
        return this.scheduler.checkPetHunger();
    }
  }
}
