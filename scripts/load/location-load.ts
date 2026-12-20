/**
 * 위치 업로드 부하 테스트.
 *
 * 실행 중인 서버에 가짜 커플 N 쌍을 DB 에 직접 만들고 access token 을 서명한다.
 * 커플마다 데이트를 시작하고, 두 사람이 각자 --interval 초마다 --batch 개 포인트를
 * POST /v1/dates/:id/locations 로 올린다. 요청 지연(p50/p95/p99)과 상태 코드를 센다.
 * 끝나면 만든 사용자·커플(데이트·포인트 포함)을 지운다. 운영 DB 에서 실행하지 말 것.
 *
 *   pnpm load:location --couples 200 --seconds 60 --interval 10 --batch 10
 *
 * 필요한 환경 변수: DATABASE_URL, JWT_ACCESS_SECRET (서버와 같은 값), LOAD_TARGET(기본 http://localhost:3000)
 */
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { JwtService } from '@nestjs/jwt';
import { PrismaClient } from '@prisma/client';

const { values } = parseArgs({
  options: {
    couples: { type: 'string', default: '200' },
    seconds: { type: 'string', default: '60' },
    interval: { type: 'string', default: '10' },
    batch: { type: 'string', default: '10' },
  },
});
const COUPLES = Number(values.couples);
const SECONDS = Number(values.seconds);
const INTERVAL_MS = Number(values.interval) * 1000;
const BATCH = Number(values.batch);
const TARGET = process.env.LOAD_TARGET ?? 'http://localhost:3000';
const RUN = `load-${Date.now()}`;

interface Member {
  userId: string;
  token: string;
  lat: number;
  lng: number;
}

const prisma = new PrismaClient();
const jwt = new JwtService({ secret: requireEnv('JWT_ACCESS_SECRET') });

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

async function createCouple(): Promise<[Member, Member]> {
  const members: Member[] = [];
  for (let i = 0; i < 2; i++) {
    const user = await prisma.user.create({
      data: { name: `${RUN}-${i}`, devices: { create: { platform: 'IOS' } } },
      include: { devices: true },
    });
    const now = Math.floor(Date.now() / 1000);
    const token = jwt.sign({
      sub: user.id,
      did: user.devices[0].id,
      iat: now,
      exp: now + SECONDS + 600,
    });
    members.push({ userId: user.id, token, lat: 37.5 + Math.random() * 0.1, lng: 127 });
  }
  await prisma.couple.create({
    data: { members: { create: members.map((m) => ({ userId: m.userId })) } },
  });
  return [members[0], members[1]];
}

async function call(path: string, token: string, body?: unknown): Promise<Response> {
  return fetch(`${TARGET}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

/** 직전 위치에서 조금 걸은 포인트 BATCH 개 (1초 간격) */
function nextBatch(member: Member) {
  const now = Date.now();
  return Array.from({ length: BATCH }, (_, k) => {
    member.lat += 0.00001;
    return {
      clientPointId: randomUUID(),
      lat: member.lat,
      lng: member.lng,
      accuracy: 8,
      speed: 1.2,
      recordedAt: new Date(now - (BATCH - 1 - k) * 1000).toISOString(),
    };
  });
}

async function main(): Promise<void> {
  console.log(
    `target=${TARGET} couples=${COUPLES} seconds=${SECONDS} interval=${INTERVAL_MS / 1000}s batch=${BATCH}`,
  );
  const couples = await Promise.all(Array.from({ length: COUPLES }, () => createCouple()));
  const dateIds = await Promise.all(
    couples.map(async ([a]) => {
      const res = await call('/v1/dates', a.token);
      if (res.status !== 201) throw new Error(`start failed: ${res.status}`);
      return ((await res.json()) as { id: string }).id;
    }),
  );

  const latencies: number[] = [];
  const statuses = new Map<string, number>();
  let accepted = 0;
  const count = (key: string) => statuses.set(key, (statuses.get(key) ?? 0) + 1);

  const upload = async (member: Member, dateId: string) => {
    const started = performance.now();
    try {
      const res = await call(`/v1/dates/${dateId}/locations`, member.token, {
        points: nextBatch(member),
      });
      latencies.push(performance.now() - started);
      count(String(res.status));
      if (res.ok) accepted += ((await res.json()) as { accepted: number }).accepted;
      else await res.arrayBuffer();
    } catch {
      count('NETWORK_ERROR');
    }
  };

  // 기기마다 시작 시점을 흩어 실제처럼 고르게 들어오게
  const timers: NodeJS.Timeout[] = [];
  couples.forEach((pair, i) => {
    for (const member of pair) {
      const offset = Math.random() * INTERVAL_MS;
      timers.push(
        setTimeout(() => {
          void upload(member, dateIds[i]);
          timers.push(setInterval(() => void upload(member, dateIds[i]), INTERVAL_MS));
        }, offset),
      );
    }
  });

  await new Promise((r) => setTimeout(r, SECONDS * 1000));
  timers.forEach((t) => clearInterval(t));
  await new Promise((r) => setTimeout(r, 3000));

  const sorted = [...latencies].sort((a, b) => a - b);
  const round = (v: number) => Math.round(v);
  console.log(
    JSON.stringify(
      {
        devices: couples.length * 2,
        requests: latencies.length,
        requestsPerSecond: round(latencies.length / SECONDS),
        pointsAccepted: accepted,
        latencyMs: {
          p50: round(percentile(sorted, 50)),
          p95: round(percentile(sorted, 95)),
          p99: round(percentile(sorted, 99)),
          max: round(sorted.at(-1) ?? 0),
        },
        statuses: Object.fromEntries(statuses),
      },
      null,
      2,
    ),
  );
}

async function cleanup(): Promise<void> {
  const users = await prisma.user.findMany({
    where: { name: { startsWith: RUN } },
    select: { id: true, memberships: { select: { coupleId: true } } },
  });
  const coupleIds = users.flatMap((u) => u.memberships.map((m) => m.coupleId));
  // 데이트·위치 포인트는 커플 cascade 로 함께 삭제
  await prisma.couple.deleteMany({ where: { id: { in: coupleIds } } });
  await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  await prisma.$disconnect();
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => void cleanup());
