import { execSync } from 'node:child_process';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer } from '@testcontainers/redis';

/**
 * e2e 시작 전에 실제 Postgres/Redis 컨테이너를 띄우고 마이그레이션을 적용한다.
 * process.env 로 전달하므로 --runInBand 로 실행한다.
 */
export default async function globalSetup(): Promise<void> {
  const [postgres, redis] = await Promise.all([
    new PostgreSqlContainer('postgres:16-alpine').start(),
    new RedisContainer('redis:7-alpine').start(),
  ]);

  process.env.NODE_ENV = 'test';
  process.env.LOG_LEVEL = 'silent';
  // 예약 작업은 테스트가 Clock 을 정한 뒤 직접 호출한다
  process.env.JOBS_ENABLED = 'false';
  process.env.DATABASE_URL = postgres.getConnectionUri();
  process.env.REDIS_URL = redis.getConnectionUrl();
  process.env.JWT_ACCESS_SECRET = 'e2e-access-secret-0123456789';
  process.env.JWT_REFRESH_SECRET = 'e2e-refresh-secret-0123456789';

  execSync('pnpm prisma migrate deploy', { env: process.env, stdio: 'ignore' });
  execSync('pnpm prisma db seed', { env: process.env, stdio: 'ignore' });

  globalThis.__E2E_CONTAINERS__ = [postgres, redis];
}
