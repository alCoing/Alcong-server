import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { PhotoImageService } from './photos/photo-image.service';
import { DateSummaryService } from './summary/date-summary.service';

export const DATE_QUEUE = 'dates';

export enum DateJobName {
  /** 데이트 요약 (data: dateId) */
  SUMMARY = 'summary',
  /** 사진 썸네일·표시용 이미지 (data: photoId) */
  PHOTO_IMAGE = 'photo-image',
}

export interface DateJobData {
  dateId?: string;
  photoId?: string;
}

@Processor(DATE_QUEUE)
export class DatesProcessor extends WorkerHost {
  private readonly logger = new Logger(DatesProcessor.name);

  constructor(
    private readonly summary: DateSummaryService,
    private readonly images: PhotoImageService,
  ) {
    super();
  }

  async process(job: Job<DateJobData>): Promise<void> {
    const lastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    const { dateId, photoId } = job.data;
    switch (job.name as DateJobName) {
      case DateJobName.SUMMARY:
        if (!dateId) return;
        try {
          await this.summary.summarize(dateId);
        } catch (e) {
          if (lastAttempt) await this.summary.markFailed(dateId);
          throw e;
        }
        return;
      case DateJobName.PHOTO_IMAGE:
        if (!photoId) return;
        try {
          await this.images.generate(photoId);
        } catch (e) {
          if (lastAttempt) await this.images.markFailed(photoId);
          throw e;
        }
        return;
    }
  }

  /** 연결 끊김 등 워커 오류. 리스너가 없으면 처리되지 않은 오류가 된다 */
  @OnWorkerEvent('error')
  onError(e: Error): void {
    this.logger.error(`worker error: ${e.message}`);
  }
}
