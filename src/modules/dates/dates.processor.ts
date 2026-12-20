import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { DateSummaryService } from './date-summary.service';

export const DATE_QUEUE = 'dates';

export enum DateJobName {
  SUMMARY = 'summary',
}

export interface SummaryJobData {
  dateId: string;
}

@Processor(DATE_QUEUE)
export class DateSummaryProcessor extends WorkerHost {
  private readonly logger = new Logger(DateSummaryProcessor.name);

  constructor(private readonly summary: DateSummaryService) {
    super();
  }

  async process(job: Job<SummaryJobData>): Promise<void> {
    if ((job.name as DateJobName) !== DateJobName.SUMMARY) return;
    try {
      await this.summary.summarize(job.data.dateId);
    } catch (e) {
      const lastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      if (lastAttempt) await this.summary.markFailed(job.data.dateId);
      throw e;
    }
  }

  /** 연결 끊김 등 워커 오류. 리스너가 없으면 처리되지 않은 오류가 된다 */
  @OnWorkerEvent('error')
  onError(e: Error): void {
    this.logger.error(`worker error: ${e.message}`);
  }
}
