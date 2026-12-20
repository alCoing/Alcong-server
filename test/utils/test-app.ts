import { INestApplication } from '@nestjs/common';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import Redis from 'ioredis';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { Clock } from '../../src/common/time/clock';
import { SOCIAL_VERIFIERS } from '../../src/modules/auth/verifiers/social-verifier';
import { GeocodingProvider } from '../../src/modules/geocoding/geocoding-provider';
import { PushProvider } from '../../src/modules/notifications/push-provider';
import { Storage } from '../../src/modules/storage/storage';
import { PrismaService } from '../../src/prisma/prisma.service';
import { REDIS } from '../../src/redis/redis.module';
import { FakeGeocodingProvider } from './fake-geocoding';
import { FakePushProvider } from './fake-push';
import { fakeSocialVerifiers } from './fake-social';
import { FakeStorage } from './fake-storage';
import { TestClock } from './test-clock';

export interface TestContext {
  app: INestApplication;
  /** 소켓 접속용 주소 (http://127.0.0.1:port) */
  baseUrl: string;
  clock: TestClock;
  push: FakePushProvider;
  storage: FakeStorage;
  geocoding: FakeGeocodingProvider;
  prisma: PrismaService;
  redis: Redis;
  close: () => Promise<void>;
}

/** 외부 연동은 가짜 구현으로 바꾼 테스트 앱 */
export async function createTestApp(
  customize?: (builder: TestingModuleBuilder) => TestingModuleBuilder,
): Promise<TestContext> {
  const clock = new TestClock();
  const push = new FakePushProvider();
  const storage = new FakeStorage();
  const geocoding = new FakeGeocodingProvider();
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Clock)
    .useValue(clock)
    .overrideProvider(SOCIAL_VERIFIERS)
    .useValue(fakeSocialVerifiers())
    .overrideProvider(PushProvider)
    .useValue(push)
    .overrideProvider(Storage)
    .useValue(storage)
    .overrideProvider(GeocodingProvider)
    .useValue(geocoding);
  if (customize) builder = customize(builder);

  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.listen(0, '127.0.0.1');
  const baseUrl = await app.getUrl();

  const prisma = app.get(PrismaService);
  const redis = app.get<Redis>(REDIS);
  await resetState(prisma, redis);

  return { app, baseUrl, clock, push, storage, geocoding, prisma, redis, close: () => app.close() };
}

/** 마이그레이션 기록은 비우지 않는다 */
const KEEP_TABLES = ['_prisma_migrations'];

/** 모든 테이블 비우기 + Redis 비우기 */
export async function resetState(prisma: PrismaService, redis: Redis): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public'`;
  const targets = tables.filter((t) => !KEEP_TABLES.includes(t.tablename));
  if (targets.length > 0) {
    const list = targets.map((t) => `"public"."${t.tablename}"`).join(', ');
    // 앞 테스트의 백그라운드 작업(요약·썸네일)과 잠금이 엇갈리면 교착이 날 수 있어 다시 시도
    for (let attempt = 1; ; attempt++) {
      try {
        await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
        break;
      } catch (e) {
        const deadlock = e instanceof Error && e.message.includes('40P01');
        if (!deadlock || attempt >= 5) throw e;
        await new Promise((r) => setTimeout(r, 100 * attempt));
      }
    }
  }
  await redis.flushdb();
}
