import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import {
  auth,
  createCouple,
  renewTokens,
  TestCouple,
  TestUser,
  uploadKey,
} from '../utils/factories';
import { socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

const MIN = 60_000;
const START = new Date('2026-12-10T03:00:00.000Z'); // KST 12:00
const CAFE = { lat: 37.5445, lng: 127.0557 };
const north = (lat: number, m: number): number => lat + m / 111_195;
const RESTAURANT = { lat: north(CAFE.lat, 1_200), lng: CAFE.lng };
const minute = (m: number): string => new Date(START.getTime() + m * MIN).toISOString();

/** 카페 1시간 → 15분 걷기 → 식당 1시간 (1분 간격) */
function cafeWalkRestaurant() {
  const pts: Array<[number, number, number]> = [];
  for (let m = 0; m <= 60; m++) pts.push([m, north(CAFE.lat, (m % 3) * 10), CAFE.lng]);
  for (let k = 1; k <= 15; k++) pts.push([60 + k, north(CAFE.lat, k * 80), CAFE.lng]);
  for (let m = 76; m <= 136; m++)
    pts.push([m, north(RESTAURANT.lat, (m % 3) * 10), RESTAURANT.lng]);
  return pts.map(([m, lat, lng]) => ({
    clientPointId: randomUUID(),
    lat,
    lng,
    accuracy: 10,
    recordedAt: minute(m),
  }));
}

describe('Date records (e2e)', () => {
  let ctx: TestContext;
  let jpeg: Buffer;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
    jpeg = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#39f' } })
      .jpeg()
      .toBuffer();
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
    ctx.clock.set(START);
    ctx.geocoding.clear();
    ctx.geocoding.add(CAFE.lat, CAFE.lng, '어니언 성수', '서울 성동구 아차산로9길 8');
    ctx.geocoding.add(RESTAURANT.lat, RESTAURANT.lng, '성수 파스타', '서울 성동구 연무장길 1');
  });

  afterAll(async () => {
    await ctx.close();
  });

  async function waitUntil(check: () => Promise<boolean>): Promise<void> {
    for (let i = 0; i < 100; i++) {
      if (await check()) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('condition not met');
  }

  async function addPhoto(user: TestUser, dateId: string, takenAt: string): Promise<string> {
    const key = await uploadKey(ctx, user, 'DATE_PHOTO');
    ctx.storage.put(key, jpeg);
    const res = await http()
      .post(`/v1/dates/${dateId}/photos`)
      .set(...auth(user))
      .send({ clientAssetId: randomUUID(), key, takenAt })
      .expect(201);
    return res.body.id as string;
  }

  /** 카페·식당 데이트 하나 (사진 1장, 요약·이미지 완료까지) */
  async function fullDate(c: TestCouple): Promise<{ id: string; photoId: string }> {
    const id: string = (
      await http()
        .post('/v1/dates')
        .set(...auth(c.a))
        .expect(201)
    ).body.id;
    ctx.clock.set(new Date(START.getTime() + 140 * MIN));
    renewTokens(ctx, c.a, c.b);
    await http()
      .post(`/v1/dates/${id}/locations`)
      .set(...auth(c.a))
      .send({ points: cafeWalkRestaurant() })
      .expect(200);
    const photoId = await addPhoto(c.b, id, minute(30));
    await http()
      .post(`/v1/dates/${id}/end`)
      .set(...auth(c.a))
      .expect(200);
    await waitUntil(async () => {
      const date = await ctx.prisma.dateSession.findUniqueOrThrow({ where: { id } });
      const photo = await ctx.prisma.datePhoto.findUniqueOrThrow({ where: { id: photoId } });
      return date.summaryStatus === 'READY' && photo.imageStatus === 'READY';
    });
    return { id, photoId };
  }

  async function startAt(c: TestCouple, iso: string, endAfterMin = 60): Promise<string> {
    ctx.clock.set(iso);
    renewTokens(ctx, c.a, c.b);
    const id: string = (
      await http()
        .post('/v1/dates')
        .set(...auth(c.a))
        .expect(201)
    ).body.id;
    ctx.clock.advanceMinutes(endAfterMin);
    renewTokens(ctx, c.a, c.b);
    await http()
      .post(`/v1/dates/${id}/end`)
      .set(...auth(c.a))
      .expect(200);
    return id;
  }

  describe('detail', () => {
    it('returns summary, route, stays, photos and a time-ordered timeline', async () => {
      const c = await createCouple(ctx);
      const { id, photoId } = await fullDate(c);

      const res = await http()
        .get(`/v1/dates/${id}`)
        .set(...auth(c.b))
        .expect(200);
      const body = res.body;
      expect(body).toMatchObject({
        id,
        status: 'ENDED',
        localDate: '2026-12-10',
        summaryStatus: 'READY',
        durationSec: 140 * 60,
        distanceM: expect.any(Number),
        movingSec: expect.any(Number),
      });
      expect(body.route.length).toBeGreaterThanOrEqual(2);
      expect(body.route[0]).toEqual([expect.any(Number), expect.any(Number)]);

      expect(body.stays).toHaveLength(2);
      expect(body.stays[0]).toMatchObject({
        seq: 0,
        placeName: '어니언 성수',
        address: '서울 성동구 아차산로9길 8',
        nameEdited: false,
        durationSec: expect.any(Number),
      });
      expect(body.photos).toEqual([
        expect.objectContaining({
          id: photoId,
          imageStatus: 'READY',
          locationSource: 'ROUTE',
          thumbUrl: expect.stringContaining('_thumb.jpg'),
          displayUrl: expect.stringContaining('_display.jpg'),
        }),
      ]);
      // 원본 키·URL 은 어디에도 없다
      const row = await ctx.prisma.datePhoto.findUniqueOrThrow({ where: { id: photoId } });
      expect(JSON.stringify(body)).not.toContain(row.originalKey);

      expect(body.timeline).toEqual([
        { type: 'STAY', id: body.stays[0].id, at: minute(0) },
        { type: 'PHOTO', id: photoId, at: minute(30) },
        { type: 'STAY', id: body.stays[1].id, at: body.stays[1].arrivedAt },
      ]);
    });

    it('returns empty route and stays before the summary is ready', async () => {
      const c = await createCouple(ctx);
      const id: string = (
        await http()
          .post('/v1/dates')
          .set(...auth(c.a))
          .expect(201)
      ).body.id;
      const res = await http()
        .get(`/v1/dates/${id}`)
        .set(...auth(c.a))
        .expect(200);
      expect(res.body).toMatchObject({
        status: 'ACTIVE',
        summaryStatus: 'PENDING',
        route: [],
        stays: [],
        photos: [],
        timeline: [],
      });
    });

    it('hides dates of other couples', async () => {
      const c = await createCouple(ctx);
      const other = await createCouple(ctx);
      const id: string = (
        await http()
          .post('/v1/dates')
          .set(...auth(c.a))
          .expect(201)
      ).body.id;
      const res = await http()
        .get(`/v1/dates/${id}`)
        .set(...auth(other.a))
        .expect(404);
      expect(res.body.error.code).toBe('DATE_NOT_FOUND');
    });
  });

  describe('list', () => {
    it('lists newest first with cover, place names and photo count', async () => {
      const c = await createCouple(ctx);
      const { id } = await fullDate(c);
      const older = await startAt(c, '2026-12-05T03:00:00.000Z');

      const res = await http()
        .get('/v1/dates')
        .set(...auth(c.a))
        .expect(200);
      expect(res.body.nextCursor).toBeNull();
      expect(res.body.items.map((d: { id: string }) => d.id)).toEqual([id, older]);
      expect(res.body.items[0]).toEqual({
        id,
        status: 'ENDED',
        localDate: '2026-12-10',
        startedAt: START.toISOString(),
        endedAt: minute(140),
        summaryStatus: 'READY',
        distanceM: expect.any(Number),
        durationSec: 140 * 60,
        photoCount: 1,
        coverThumbUrl: expect.stringContaining('_thumb.jpg'),
        placeNames: ['어니언 성수', '성수 파스타'],
      });
      expect(res.body.items[1]).toMatchObject({ photoCount: 0, coverThumbUrl: null });
    });

    it('filters by month in the couple timezone and paginates with a cursor', async () => {
      const c = await createCouple(ctx);
      // KST 11-30 23:50 시작 → 11월 데이트
      const november = await startAt(c, '2026-11-30T14:50:00.000Z', 30);
      // KST 12-01 00:30 시작 → 12월 데이트
      const dec1 = await startAt(c, '2026-11-30T15:30:00.000Z');
      const dec2 = await startAt(c, '2026-12-02T03:00:00.000Z');
      const dec3 = await startAt(c, '2026-12-03T03:00:00.000Z');

      const nov = await http()
        .get('/v1/dates?month=2026-11')
        .set(...auth(c.a))
        .expect(200);
      expect(nov.body.items.map((d: { id: string }) => d.id)).toEqual([november]);
      expect(nov.body.items[0].localDate).toBe('2026-11-30');

      const page1 = await http()
        .get('/v1/dates?month=2026-12&limit=2')
        .set(...auth(c.b))
        .expect(200);
      expect(page1.body.items.map((d: { id: string }) => d.id)).toEqual([dec3, dec2]);
      expect(page1.body.nextCursor).toBe(dec2);

      const page2 = await http()
        .get(`/v1/dates?month=2026-12&limit=2&cursor=${page1.body.nextCursor}`)
        .set(...auth(c.b))
        .expect(200);
      expect(page2.body.items.map((d: { id: string }) => d.id)).toEqual([dec1]);
      expect(page2.body.items[0].localDate).toBe('2026-12-01');
      expect(page2.body.nextCursor).toBeNull();
    });

    it('rejects a malformed month and shows only my couple', async () => {
      const c = await createCouple(ctx);
      const other = await createCouple(ctx);
      await startAt(c, '2026-12-02T03:00:00.000Z');
      renewTokens(ctx, other.a);
      await http()
        .get('/v1/dates?month=2026-13')
        .set(...auth(c.a))
        .expect(400);
      const res = await http()
        .get('/v1/dates')
        .set(...auth(other.a))
        .expect(200);
      expect(res.body.items).toEqual([]);
    });
  });

  describe('delete', () => {
    it('lets either member delete with locations, stays, photos and files', async () => {
      const c = await createCouple(ctx);
      const { id, photoId } = await fullDate(c);
      const photo = await ctx.prisma.datePhoto.findUniqueOrThrow({ where: { id: photoId } });
      const starter = await socketClient(ctx, c.a.accessToken);
      const event = starter.next('date:deleted');

      await http()
        .delete(`/v1/dates/${id}`)
        .set(...auth(c.b))
        .expect(204);
      expect(await event).toEqual({ dateId: id });
      starter.close();

      expect(await ctx.prisma.dateSession.count()).toBe(0);
      expect(await ctx.prisma.dateLocation.count()).toBe(0);
      expect(await ctx.prisma.dateStay.count()).toBe(0);
      expect(await ctx.prisma.datePhoto.count()).toBe(0);
      expect(await ctx.prisma.upload.count({ where: { key: photo.originalKey } })).toBe(0);
      expect(ctx.storage.deleted).toEqual(
        expect.arrayContaining([photo.originalKey, photo.thumbKey, photo.displayKey]),
      );
      await http()
        .get(`/v1/dates/${id}`)
        .set(...auth(c.a))
        .expect(404);
    });

    it('returns 404 for other couples', async () => {
      const c = await createCouple(ctx);
      const other = await createCouple(ctx);
      const id: string = (
        await http()
          .post('/v1/dates')
          .set(...auth(c.a))
          .expect(201)
      ).body.id;
      await http()
        .delete(`/v1/dates/${id}`)
        .set(...auth(other.b))
        .expect(404);
      expect(await ctx.prisma.dateSession.count()).toBe(1);
    });
  });
});
