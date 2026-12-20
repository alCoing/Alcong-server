import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DatesService } from '../../src/modules/dates/dates.service';
import { auth, createCouple, renewTokens, TestCouple, TestUser } from '../utils/factories';
import { settle, socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

interface Point {
  clientPointId: string;
  lat: number;
  lng: number;
  accuracy: number;
  recordedAt: string;
}

function point(recordedAt: Date, overrides: Partial<Point> = {}): Point {
  return {
    clientPointId: randomUUID(),
    lat: 37.5665,
    lng: 126.978,
    accuracy: 10,
    recordedAt: recordedAt.toISOString(),
    ...overrides,
  };
}

describe('Dates (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
    ctx.clock.set('2026-12-10T05:00:00.000Z'); // KST 14:00
    ctx.push.clear();
  });

  afterAll(async () => {
    await ctx.close();
  });

  const start = (user: TestUser) =>
    http()
      .post('/v1/dates')
      .set(...auth(user));

  const upload = (user: TestUser, id: string, points: Point[]) =>
    http()
      .post(`/v1/dates/${id}/locations`)
      .set(...auth(user))
      .send({ points });

  describe('start', () => {
    it('creates a date, emits date:started and pushes DATE_STARTED to the partner', async () => {
      const c = await createCouple(ctx);
      const partner = await socketClient(ctx, c.b.accessToken);
      const event = partner.next('date:started');

      const res = await start(c.a).expect(201);
      expect(res.body).toMatchObject({
        id: expect.any(String),
        status: 'ACTIVE',
        localDate: '2026-12-10',
        startedAt: '2026-12-10T05:00:00.000Z',
        endedAt: null,
        startedById: c.a.userId,
        endedById: null,
        summaryStatus: 'PENDING',
      });
      expect(await event).toMatchObject({ id: res.body.id, status: 'ACTIVE' });
      await settle();
      const pushes = ctx.push.ofType('DATE_STARTED');
      expect(pushes.map((p) => p.token)).toEqual([c.b.pushToken]);
      expect(pushes[0].message.data).toMatchObject({ dateId: res.body.id });
      partner.close();
    });

    it('joins the active date when the partner starts too (200, same id)', async () => {
      const c = await createCouple(ctx);
      const first = await start(c.a).expect(201);
      const second = await start(c.b).expect(200);
      expect(second.body.id).toBe(first.body.id);
      expect(await ctx.prisma.dateSession.count()).toBe(1);
    });

    it('keeps one active date when both start at the same time', async () => {
      const c = await createCouple(ctx);
      const results = await Promise.all([start(c.a), start(c.b), start(c.a), start(c.b)]);
      const ids = new Set(results.map((r) => r.body.id));
      expect(ids.size).toBe(1);
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(results.every((r) => r.status === 201 || r.status === 200)).toBe(true);
      expect(await ctx.prisma.dateSession.count({ where: { status: 'ACTIVE' } })).toBe(1);
    });

    it('uses the couple local date (KST) for localDate', async () => {
      const c = await createCouple(ctx);
      ctx.clock.set('2026-12-10T15:30:00.000Z'); // KST 12-11 00:30
      renewTokens(ctx, c.a, c.b);
      const res = await start(c.a).expect(201);
      expect(res.body.localDate).toBe('2026-12-11');
    });

    it('requires a couple', async () => {
      const c = await createCouple(ctx);
      await http()
        .delete('/v1/couple')
        .set(...auth(c.a))
        .expect(204);
      const res = await start(c.a).expect(404);
      expect(res.body.error.code).toBe('COUPLE_NOT_FOUND');
    });
  });

  describe('active', () => {
    it('returns the active date or null', async () => {
      const c = await createCouple(ctx);
      let res = await http()
        .get('/v1/dates/active')
        .set(...auth(c.b))
        .expect(200);
      expect(res.body).toEqual({ date: null });

      const started = await start(c.a).expect(201);
      res = await http()
        .get('/v1/dates/active')
        .set(...auth(c.b))
        .expect(200);
      expect(res.body.date).toMatchObject({ id: started.body.id, status: 'ACTIVE' });
    });
  });

  describe('end', () => {
    it('lets either member end the date and emits date:ended', async () => {
      const c = await createCouple(ctx);
      const started = await start(c.a).expect(201);
      const socket = await socketClient(ctx, c.a.accessToken);
      const event = socket.next('date:ended');

      ctx.clock.advanceHours(3);
      renewTokens(ctx, c.a, c.b);
      const res = await http()
        .post(`/v1/dates/${started.body.id}/end`)
        .set(...auth(c.b))
        .expect(200);
      expect(res.body).toMatchObject({
        id: started.body.id,
        status: 'ENDED',
        endedAt: '2026-12-10T08:00:00.000Z',
        endedById: c.b.userId,
        durationSec: 3 * 3600,
      });
      expect(await event).toMatchObject({ id: started.body.id, status: 'ENDED' });
      socket.close();

      // 재시도해도 그대로
      const again = await http()
        .post(`/v1/dates/${started.body.id}/end`)
        .set(...auth(c.a))
        .expect(200);
      expect(again.body.endedById).toBe(c.b.userId);

      // 끝난 뒤에는 새 데이트를 시작할 수 있다
      const next = await start(c.a).expect(201);
      expect(next.body.id).not.toBe(started.body.id);
    });

    it('hides dates of other couples (404)', async () => {
      const c1 = await createCouple(ctx);
      const c2 = await createCouple(ctx);
      const started = await start(c1.a).expect(201);
      const res = await http()
        .post(`/v1/dates/${started.body.id}/end`)
        .set(...auth(c2.a))
        .expect(404);
      expect(res.body.error.code).toBe('DATE_NOT_FOUND');
      await upload(c2.a, started.body.id, [point(ctx.clock.now())]).expect(404);
    });

    it('rejects a malformed id', async () => {
      const c = await createCouple(ctx);
      const res = await http()
        .post('/v1/dates/not-a-uuid/end')
        .set(...auth(c.a))
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
  });

  describe('auto end', () => {
    it('ends dates older than 12h at the last location point', async () => {
      const c = await createCouple(ctx);
      const started = await start(c.a).expect(201);
      const lastAt = new Date('2026-12-10T09:00:00.000Z');
      ctx.clock.set(lastAt);
      renewTokens(ctx, c.a, c.b);
      await upload(c.a, started.body.id, [point(lastAt)]).expect(200);

      const dates = ctx.app.get(DatesService);
      ctx.clock.advanceHours(5); // 시작 후 9시간: 아직
      expect(await dates.autoEndStale()).toBe(0);

      ctx.clock.advanceHours(4); // 시작 후 13시간
      expect(await dates.autoEndStale()).toBe(1);
      const row = await ctx.prisma.dateSession.findUniqueOrThrow({
        where: { id: started.body.id },
      });
      expect(row.status).toBe('ENDED');
      expect(row.endedAt?.toISOString()).toBe(lastAt.toISOString());
      expect(row.endedById).toBeNull();
      expect(row.durationSec).toBe(4 * 3600);
    });

    it('ends at start + 12h when there are no points', async () => {
      const c = await createCouple(ctx);
      const started = await start(c.a).expect(201);
      ctx.clock.advanceHours(13);
      expect(await ctx.app.get(DatesService).autoEndStale()).toBe(1);
      const row = await ctx.prisma.dateSession.findUniqueOrThrow({
        where: { id: started.body.id },
      });
      expect(row.endedAt?.toISOString()).toBe('2026-12-10T17:00:00.000Z');
    });
  });

  describe('locations', () => {
    let c: TestCouple;
    let dateId: string;

    beforeEach(async () => {
      c = await createCouple(ctx);
      dateId = (await start(c.a).expect(201)).body.id;
      ctx.clock.advanceMinutes(30);
      renewTokens(ctx, c.a, c.b);
    });

    it('stores points per user and reports accepted/duplicated/rejected', async () => {
      const now = ctx.clock.now();
      const good = [point(new Date(now.getTime() - 60_000)), point(now)];
      const bad = [
        point(now, { accuracy: 150 }), // 정확도 낮음
        point(new Date('2026-12-10T04:00:00.000Z')), // 시작 전
        point(new Date(now.getTime() + 10 * 60_000)), // 미래
      ];
      const res = await upload(c.a, dateId, [...good, ...bad]).expect(200);
      expect(res.body).toEqual({ accepted: 2, duplicated: 0, rejected: 3 });

      // 같은 배치 재전송: 한 번만 저장
      const again = await upload(c.a, dateId, good).expect(200);
      expect(again.body).toEqual({ accepted: 0, duplicated: 2, rejected: 0 });

      await upload(c.b, dateId, [point(now)]).expect(200);
      const rows = await ctx.prisma.dateLocation.findMany({ where: { sessionId: dateId } });
      expect(rows).toHaveLength(3);
      expect(rows.filter((r) => r.userId === c.a.userId)).toHaveLength(2);
      expect(rows.filter((r) => r.userId === c.b.userId)).toHaveLength(1);
    });

    it('accepts late uploads for 10 minutes after the end, then 409', async () => {
      const pointAt = ctx.clock.now();
      await http()
        .post(`/v1/dates/${dateId}/end`)
        .set(...auth(c.a))
        .expect(200);

      ctx.clock.advanceMinutes(9);
      renewTokens(ctx, c.a, c.b);
      const late = await upload(c.b, dateId, [point(pointAt)]).expect(200);
      expect(late.body.accepted).toBe(1);

      ctx.clock.advanceMinutes(2);
      renewTokens(ctx, c.a, c.b);
      const res = await upload(c.b, dateId, [point(pointAt)]).expect(409);
      expect(res.body.error.code).toBe('DATE_NOT_ACTIVE');
    });

    it('rejects an empty batch or more than 500 points', async () => {
      await upload(c.a, dateId, []).expect(400);
      const now = ctx.clock.now();
      const many = Array.from({ length: 501 }, () => point(now));
      const res = await upload(c.a, dateId, many).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('validates point fields', async () => {
      const res = await upload(c.a, dateId, [
        { ...point(ctx.clock.now()), clientPointId: 'x', lat: 'a' as unknown as number },
      ]).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });
  });
});
