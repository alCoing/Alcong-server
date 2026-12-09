/**
 * 소켓 부하 테스트 (같이 그리기 + 채팅).
 *
 * 실행 중인 서버에 가짜 커플 N 쌍을 DB 에 직접 만들고 access token 을 서명해 접속한다.
 * 각 커플은 캔버스에 입장해 한 명이 canvas:points 를 주기적으로 보내고 상대가 받는 지연을 잰다.
 * 끝나면 만든 사용자·커플을 지운다. 운영 DB 에서 실행하지 말 것.
 *
 *   pnpm load:socket -- --couples 50 --seconds 30 --interval 40
 *
 * 필요한 환경 변수: DATABASE_URL, JWT_ACCESS_SECRET (서버와 같은 값), LOAD_TARGET(기본 http://localhost:3000)
 */
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { JwtService } from '@nestjs/jwt';
import { PrismaClient } from '@prisma/client';
import { io, Socket } from 'socket.io-client';

const { values } = parseArgs({
  options: {
    couples: { type: 'string', default: '20' },
    seconds: { type: 'string', default: '20' },
    interval: { type: 'string', default: '40' },
    chat: { type: 'string', default: '5', short: 'c' },
  },
});
const COUPLES = Number(values.couples);
const SECONDS = Number(values.seconds);
const INTERVAL_MS = Number(values.interval);
/** 커플당 초당 채팅 수 */
const CHAT_PER_SECOND = Number(values.chat) / 60;
const TARGET = process.env.LOAD_TARGET ?? 'http://localhost:3000';
const RUN = `load-${Date.now()}`;

interface Member {
  userId: string;
  token: string;
  socket?: Socket;
}

interface Ack {
  ok: boolean;
  error?: { code: string };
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
    const token = jwt.sign({ sub: user.id, did: user.devices[0].id, iat: now, exp: now + 3600 });
    members.push({ userId: user.id, token });
  }
  await prisma.couple.create({
    data: { members: { create: members.map((m) => ({ userId: m.userId })) } },
  });
  return [members[0], members[1]];
}

function connect(member: Member): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = io(`${TARGET}/rt`, {
      auth: { token: member.token },
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

async function main(): Promise<void> {
  console.log(`target=${TARGET} couples=${COUPLES} seconds=${SECONDS} interval=${INTERVAL_MS}ms`);
  const couples = await Promise.all(Array.from({ length: COUPLES }, () => createCouple()));

  const connectStart = Date.now();
  for (const pair of couples) {
    for (const m of pair) m.socket = await connect(m);
  }
  const connectMs = Date.now() - connectStart;

  for (const pair of couples) {
    for (const m of pair) {
      const ack = (await m.socket!.timeout(5000).emitWithAck('canvas:join')) as Ack;
      if (!ack.ok) throw new Error(`canvas:join failed: ${ack.error?.code}`);
    }
  }

  const latencies: number[] = [];
  const errors = new Map<string, number>();
  let sent = 0;
  let chats = 0;
  const countError = (code: string) => errors.set(code, (errors.get(code) ?? 0) + 1);

  for (const [, receiver] of couples) {
    receiver.socket!.on('canvas:points', (payload: { points: number[][] }) => {
      latencies.push(Date.now() - payload.points[0][2]);
    });
  }

  const timers: NodeJS.Timeout[] = [];
  for (const [sender] of couples) {
    const strokeId = randomUUID();
    timers.push(
      setInterval(() => {
        sent++;
        sender
          .socket!.timeout(5000)
          .emitWithAck('canvas:points', {
            strokeId,
            color: '#FF6B9D',
            width: 4,
            points: [
              [10, 10, Date.now()],
              [12, 14, Date.now()],
            ],
          })
          .then((ack: Ack) => {
            if (!ack.ok) countError(ack.error?.code ?? 'UNKNOWN');
          })
          .catch(() => countError('ACK_TIMEOUT'));
      }, INTERVAL_MS),
    );
    timers.push(
      setInterval(() => {
        if (Math.random() >= CHAT_PER_SECOND) return;
        chats++;
        sender
          .socket!.timeout(5000)
          .emitWithAck('chat:send', { clientMessageId: randomUUID(), type: 'TEXT', text: 'load' })
          .then((ack: Ack) => {
            if (!ack.ok) countError(`chat:${ack.error?.code ?? 'UNKNOWN'}`);
          })
          .catch(() => countError('chat:ACK_TIMEOUT'));
      }, 1000),
    );
  }

  await new Promise((r) => setTimeout(r, SECONDS * 1000));
  timers.forEach(clearInterval);
  await new Promise((r) => setTimeout(r, 1000));

  const sorted = [...latencies].sort((a, b) => a - b);
  console.log(
    JSON.stringify(
      {
        sockets: couples.length * 2,
        connectMs,
        pointsSent: sent,
        pointsReceived: latencies.length,
        pointsPerSecond: Math.round(sent / SECONDS),
        relayLatencyMs: {
          p50: percentile(sorted, 50),
          p95: percentile(sorted, 95),
          p99: percentile(sorted, 99),
          max: sorted.at(-1) ?? 0,
        },
        chatsSent: chats,
        errors: Object.fromEntries(errors),
      },
      null,
      2,
    ),
  );

  for (const pair of couples) for (const m of pair) m.socket?.close();
}

async function cleanup(): Promise<void> {
  const users = await prisma.user.findMany({
    where: { name: { startsWith: RUN } },
    select: { id: true, memberships: { select: { coupleId: true } } },
  });
  const coupleIds = users.flatMap((u) => u.memberships.map((m) => m.coupleId));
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
