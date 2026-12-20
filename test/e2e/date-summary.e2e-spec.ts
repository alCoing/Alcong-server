import { getQueueToken } from '@nestjs/bullmq';
import { randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';
import request from 'supertest';
import { DATE_QUEUE } from '../../src/modules/dates/summary/date-summary.processor';
import { DateSummaryService } from '../../src/modules/dates/summary/date-summary.service';
import { GeocodingService } from '../../src/modules/geocoding/geocoding.service';
import { auth, createCouple, renewTokens, TestCouple, TestUser } from '../utils/factories';
import { socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

const MIN = 60_000;
const START = new Date('2026-12-10T03:00:00.000Z'); // KST 12:00
const CAFE = { lat: 37.5445, lng: 127.0557 };
/** 위도 1도 ≈ 111.2km. 북쪽으로 m 만큼 */
const north = (lat: number, m: number): number => lat + m / 111_195;
const RESTAURANT = { lat: north(CAFE.lat, 1_200), lng: CAFE.lng };

interface Point {
  clientPointId: string;
  lat: number;
  lng: number;
  accuracy: number;
  recordedAt: string;
}

const at = (minute: number, lat: number, lng: number): Point => ({
  clientPointId: randomUUID(),
  lat,
  lng,
  accuracy: 10,
  recordedAt: new Date(START.getTime() + minute * MIN).toISOString(),
});

/** 카페 1시간 → 15분 동안 1.2km 걷기 → 식당 1시간 (1분 간격) */
function cafeWalkRestaurant(): Point[] {
  const points: Point[] = [];
  for (let m = 0; m <= 60; m++) points.push(at(m, north(CAFE.lat, (m % 3) * 10), CAFE.lng));
  for (let k = 1; k <= 15; k++) points.push(at(60 + k, north(CAFE.lat, k * 80), CAFE.lng));
  for (let m = 76; m <= 136; m++) {
    points.push(at(m, north(RESTAURANT.lat, (m % 3) * 10), RESTAURANT.lng));
  }
  return points;
}

describe('Date summary (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
    ctx.clock.set(START);
    ctx.push.clear();
    ctx.geocoding.clear();
    ctx.geocoding.add(CAFE.lat, CAFE.lng, '어니언 성수', '서울 성동구 아차산로9길 8');
    ctx.geocoding.add(RESTAURANT.lat, RESTAURANT.lng, '성수 파스타', '서울 성동구 연무장길 1');
  });

  afterAll(async () => {
    await ctx.close();
  });

  const upload = (user: TestUser, id: string, points: Point[]) =>
    http()
      .post(`/v1/dates/${id}/locations`)
      .set(...auth(user))
      .send({ points })
      .expect(200);

  /** 데이트 시작 → (시계를 140분 뒤로) → 콜백으로 업로드 → 종료 */
  async function runDate(
    c: TestCouple,
    uploadPoints: (id: string) => Promise<unknown>,
  ): Promise<string> {
    const id: string = (
      await http()
        .post('/v1/dates')
        .set(...auth(c.a))
        .expect(201)
    ).body.id;
    ctx.clock.set(new Date(START.getTime() + 140 * MIN));
    renewTokens(ctx, c.a, c.b);
    await uploadPoints(id);
    const ended = await http()
      .post(`/v1/dates/${id}/end`)
      .set(...auth(c.a))
      .expect(200);
    expect(ended.body.summaryStatus).toBe('PENDING');
    return id;
  }

  async function waitSummary(id: string): Promise<string> {
    for (let i = 0; i < 100; i++) {
      const row = await ctx.prisma.dateSession.findUniqueOrThrow({ where: { id } });
      if (row.summaryStatus !== 'PENDING') return row.summaryStatus;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('summary did not finish');
  }

  it('computes distance, route, stays with place names and notifies both', async () => {
    const c = await createCouple(ctx);
    const socket = await socketClient(ctx, c.b.accessToken);
    const ready = socket.next('date:summary_ready', 10_000);

    const id = await runDate(c, async (dateId) => {
      await upload(c.a, dateId, cafeWalkRestaurant());
      await upload(c.b, dateId, [at(10, CAFE.lat, CAFE.lng)]);
    });
    expect(await ready).toEqual({ dateId: id });
    socket.close();

    const date = await ctx.prisma.dateSession.findUniqueOrThrow({ where: { id } });
    expect(date.summaryStatus).toBe('READY');
    expect(date.durationSec).toBe(140 * 60);
    expect(date.distanceM).toBeGreaterThan(1_150);
    expect(date.distanceM).toBeLessThan(1_300 + 2 * 61 * 20); // 머무는 동안의 흔들림 포함
    const route = date.route as number[][];
    expect(route.length).toBeGreaterThanOrEqual(2);
    expect(route.length).toBeLessThan(cafeWalkRestaurant().length);

    const stays = await ctx.prisma.dateStay.findMany({
      where: { sessionId: id },
      orderBy: { seq: 'asc' },
    });
    expect(stays.map((s) => s.placeName)).toEqual(['어니언 성수', '성수 파스타']);
    expect(stays[0].address).toBe('서울 성동구 아차산로9길 8');
    expect(stays[0].arrivedAt.toISOString()).toBe(START.toISOString());
    const staySec = stays.reduce((sum, s) => sum + s.durationSec, 0);
    expect(date.movingSec).toBe(140 * 60 - staySec);

    await new Promise((r) => setTimeout(r, 100));
    const pushes = ctx.push.ofType('DATE_SUMMARY_READY');
    expect(pushes.map((p) => p.token).sort()).toEqual([c.a.pushToken, c.b.pushToken].sort());
    expect(pushes[0].message.data).toMatchObject({ dateId: id, deeplink: `alcong://dates/${id}` });
  });

  it('uses the track with more points', async () => {
    const c = await createCouple(ctx);
    const id = await runDate(c, async (dateId) => {
      await upload(c.a, dateId, [at(1, CAFE.lat, CAFE.lng), at(2, CAFE.lat, CAFE.lng)]);
      await upload(c.b, dateId, cafeWalkRestaurant());
    });
    expect(await waitSummary(id)).toBe('READY');
    const date = await ctx.prisma.dateSession.findUniqueOrThrow({ where: { id } });
    expect(date.distanceM).toBeGreaterThan(1_150);
  });

  it('is READY without names when geocoding fails', async () => {
    ctx.geocoding.failing = true;
    const c = await createCouple(ctx);
    const id = await runDate(c, (dateId) => upload(c.a, dateId, cafeWalkRestaurant()));
    expect(await waitSummary(id)).toBe('READY');
    const stays = await ctx.prisma.dateStay.findMany({ where: { sessionId: id } });
    expect(stays).toHaveLength(2);
    expect(stays.every((s) => s.placeName === null && s.address === null)).toBe(true);
  });

  it('is READY with zero distance and no stays when there are no points', async () => {
    const c = await createCouple(ctx);
    const id = await runDate(c, async () => undefined);
    expect(await waitSummary(id)).toBe('READY');
    const date = await ctx.prisma.dateSession.findUniqueOrThrow({ where: { id } });
    expect(date).toMatchObject({ distanceM: 0, movingSec: 140 * 60, route: [] });
    expect(await ctx.prisma.dateStay.count({ where: { sessionId: id } })).toBe(0);
  });

  it('renames a stay and keeps the name when the summary is recalculated', async () => {
    const c = await createCouple(ctx);
    const id = await runDate(c, (dateId) => upload(c.a, dateId, cafeWalkRestaurant()));
    await waitSummary(id);
    const [cafe] = await ctx.prisma.dateStay.findMany({
      where: { sessionId: id },
      orderBy: { seq: 'asc' },
    });

    const res = await http()
      .patch(`/v1/dates/${id}/stays/${cafe.id}`)
      .set(...auth(c.b))
      .send({ placeName: '  우리 단골 카페  ' })
      .expect(200);
    expect(res.body).toMatchObject({ id: cafe.id, placeName: '우리 단골 카페', nameEdited: true });

    ctx.push.clear();
    await ctx.app.get(DateSummaryService).summarize(id);
    const stays = await ctx.prisma.dateStay.findMany({
      where: { sessionId: id },
      orderBy: { seq: 'asc' },
    });
    expect(stays.map((s) => s.placeName)).toEqual(['우리 단골 카페', '성수 파스타']);
    expect(stays[0].nameEdited).toBe(true);
    // 다시 계산해도 알림은 한 번만
    expect(ctx.push.ofType('DATE_SUMMARY_READY')).toHaveLength(0);
  });

  it('validates stay renames and hides other couples', async () => {
    const c = await createCouple(ctx);
    const other = await createCouple(ctx);
    const id = await runDate(c, (dateId) => upload(c.a, dateId, cafeWalkRestaurant()));
    await waitSummary(id);
    const [stay] = await ctx.prisma.dateStay.findMany({ where: { sessionId: id } });
    renewTokens(ctx, other.a);

    await http()
      .patch(`/v1/dates/${id}/stays/${stay.id}`)
      .set(...auth(c.a))
      .send({ placeName: '   ' })
      .expect(400);
    await http()
      .patch(`/v1/dates/${id}/stays/${stay.id}`)
      .set(...auth(c.a))
      .send({ placeName: 'a'.repeat(41) })
      .expect(400);
    const missing = await http()
      .patch(`/v1/dates/${id}/stays/${randomUUID()}`)
      .set(...auth(c.a))
      .send({ placeName: '카페' })
      .expect(404);
    expect(missing.body.error.code).toBe('DATE_STAY_NOT_FOUND');
    const hidden = await http()
      .patch(`/v1/dates/${id}/stays/${stay.id}`)
      .set(...auth(other.a))
      .send({ placeName: '카페' })
      .expect(404);
    expect(hidden.body.error.code).toBe('DATE_NOT_FOUND');
  });

  it('schedules a recalculation when points arrive after the end', async () => {
    const c = await createCouple(ctx);
    const id = await runDate(c, (dateId) => upload(c.a, dateId, cafeWalkRestaurant().slice(0, 30)));
    await waitSummary(id);
    await upload(c.b, id, [at(135, RESTAURANT.lat, RESTAURANT.lng)]);
    const queue = ctx.app.get<Queue>(getQueueToken(DATE_QUEUE));
    const job = await queue.getJob(`summary-late-${id}`);
    expect(job?.data).toEqual({ dateId: id });
    await job?.remove();
  });

  it('caches geocoding results by rounded coordinates', async () => {
    const geocoding = ctx.app.get(GeocodingService);
    const first = await geocoding.lookup(CAFE.lat, CAFE.lng);
    const second = await geocoding.lookup(CAFE.lat + 0.00001, CAFE.lng);
    expect(second).toEqual(first);
    expect(ctx.geocoding.calls).toBe(1);
  });
});
