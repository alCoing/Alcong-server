import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { DatesService } from '../dates/dates.service';
import { CleanupService } from './cleanup.service';
import { SchedulerService } from './scheduler.service';

export const SCHEDULER_QUEUE = 'scheduler';

export enum JobName {
  TICK = 'tick',
  CLEANUP_HOURLY = 'cleanup-hourly',
  CLEANUP_DAILY = 'cleanup-daily',
  DATE_AUTO_END = 'date-auto-end',
}

@Processor(SCHEDULER_QUEUE)
export class JobsProcessor extends WorkerHost {
  constructor(
    private readonly scheduler: SchedulerService,
    private readonly cleanup: CleanupService,
    private readonly dates: DatesService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    switch (job.name as JobName) {
      case JobName.TICK:
        return this.scheduler.tick();
      case JobName.CLEANUP_HOURLY:
        return this.cleanup.hourly();
      case JobName.CLEANUP_DAILY:
        return this.cleanup.daily();
      case JobName.DATE_AUTO_END:
        await this.dates.autoEndStale();
        return;
    }
  }
}
