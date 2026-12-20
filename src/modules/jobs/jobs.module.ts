import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Module, OnApplicationBootstrap } from '@nestjs/common';
import { Queue } from 'bullmq';
import { AppConfigService } from '../../config/app-config.service';
import { DatesModule } from '../dates/dates.module';
import { JobName, JobsProcessor, SCHEDULER_QUEUE } from './jobs.processor';
import { CleanupService } from './cleanup.service';
import { SchedulerService } from './scheduler.service';

function redisConnection(url: string) {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 6379),
    username: parsed.username || undefined,
    password: parsed.password || undefined,
    db: parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : 0,
    tls: parsed.protocol === 'rediss:' ? {} : undefined,
    // IPv4·IPv6 모두 조회 (Railway 등 IPv6 내부 네트워크)
    family: 0,
  };
}

@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        connection: redisConnection(config.get('REDIS_URL')),
        prefix: 'alcong',
      }),
    }),
    BullModule.registerQueue({
      name: SCHEDULER_QUEUE,
      defaultJobOptions: { removeOnComplete: 100, removeOnFail: 500 },
    }),
    DatesModule,
  ],
  providers: [SchedulerService, CleanupService, JobsProcessor],
  exports: [SchedulerService, CleanupService],
})
export class JobsModule implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(SCHEDULER_QUEUE) private readonly queue: Queue,
    private readonly config: AppConfigService,
  ) {}

  /** 반복 작업 등록 (여러 인스턴스가 등록해도 스케줄러 ID 로 하나만 유지) */
  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.get('JOBS_ENABLED')) return;
    await this.queue.upsertJobScheduler(JobName.TICK, { every: 60_000 }, { name: JobName.TICK });
    await this.queue.upsertJobScheduler(
      JobName.DATE_AUTO_END,
      { every: 10 * 60_000 },
      { name: JobName.DATE_AUTO_END },
    );
    // 개편으로 없어진 반복 작업(펫 배고픔) 제거
    await this.queue.removeJobScheduler('pet-hunger');
    await this.queue.upsertJobScheduler(
      JobName.CLEANUP_HOURLY,
      { pattern: '30 * * * *' },
      { name: JobName.CLEANUP_HOURLY },
    );
    // 사용량이 적은 새벽(UTC 19:00 = KST 04:00)
    await this.queue.upsertJobScheduler(
      JobName.CLEANUP_DAILY,
      { pattern: '0 19 * * *' },
      { name: JobName.CLEANUP_DAILY },
    );
  }
}
