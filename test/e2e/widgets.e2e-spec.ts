import sharp from 'sharp';
import request from 'supertest';
import { auth, createCouple, createUser, renewTokens, uploadKey } from '../utils/factories';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Widgets snapshot (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
    ctx.clock.set('2026-12-10T03:00:00.000Z'); // KST 12:00
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('returns every field in the empty state', async () => {
    const c = await createCouple(ctx);
    const res = await http()
      .get('/v1/widgets/snapshot')
      .set(...auth(c.a))
      .expect(200);
    expect(res.headers['cache-control']).toBe('private, max-age=60');
    expect(res.body).toEqual({
      generatedAt: '2026-12-10T03:00:00.000Z',
      dayCount: 97,
      nextAnniversary: { kind: 'DAYS', value: 100, date: '2026-12-13', daysLeft: 3 },
      partner: { id: c.b.userId, displayName: '지연' },
      activeDate: null,
      latestDate: null,
    });
  });

  it('includes the active date and the latest ended date with cover and place names', async () => {
    const c = await createCouple(ctx);
    const startDate = () =>
      http()
        .post('/v1/dates')
        .set(...auth(c.a))
        .expect(201);
    const first = (await startDate()).body.id as string;
    const key = await uploadKey(ctx, c.a, 'DATE_PHOTO');
    ctx.storage.put(
      key,
      await sharp({ create: { width: 64, height: 64, channels: 3, background: '#000' } })
        .jpeg()
        .toBuffer(),
    );
    await http()
      .post(`/v1/dates/${first}/photos`)
      .set(...auth(c.a))
      .send({ clientAssetId: 'w1', key, takenAt: '2026-12-10T03:00:00.000Z' })
      .expect(201);
    await http()
      .post(`/v1/dates/${first}/end`)
      .set(...auth(c.a))
      .expect(200);
    // 요약 작업이 머문 곳을 덮어쓰기 전에 끝나길 기다린 뒤 넣는다
    for (let i = 0; i < 100; i++) {
      const date = await ctx.prisma.dateSession.findUniqueOrThrow({ where: { id: first } });
      if (date.summaryStatus !== 'PENDING') break;
      await new Promise((r) => setTimeout(r, 50));
    }
    await ctx.prisma.dateStay.createMany({
      data: ['카페', '식당', '공원', '서점'].map((placeName, seq) => ({
        sessionId: first,
        seq,
        lat: 37.5,
        lng: 127,
        arrivedAt: new Date('2026-12-10T03:00:00.000Z'),
        leftAt: new Date('2026-12-10T03:20:00.000Z'),
        durationSec: 1200,
        placeName,
      })),
    });
    for (let i = 0; i < 100; i++) {
      const photo = await ctx.prisma.datePhoto.findFirstOrThrow();
      if (photo.imageStatus !== 'PENDING') break;
      await new Promise((r) => setTimeout(r, 50));
    }

    ctx.clock.advanceMinutes(10);
    renewTokens(ctx, c.a, c.b);
    const second = (await startDate()).body.id as string;

    const res = await http()
      .get('/v1/widgets/snapshot')
      .set(...auth(c.b))
      .expect(200);
    expect(res.body.activeDate).toEqual({ id: second, startedAt: '2026-12-10T03:10:00.000Z' });
    expect(res.body.latestDate).toEqual({
      id: first,
      localDate: '2026-12-10',
      coverThumbUrl: expect.stringContaining('_thumb.jpg'),
      placeNames: ['카페', '식당', '공원'],
    });
  });

  it('uses the nickname I chose', async () => {
    const c = await createCouple(ctx);
    await http()
      .patch('/v1/couple/me')
      .set(...auth(c.a))
      .send({ nicknameForPartner: '자기' })
      .expect(200);
    const res = await http()
      .get('/v1/widgets/snapshot')
      .set(...auth(c.a))
      .expect(200);
    expect(res.body.partner.displayName).toBe('자기');
  });

  it('requires a couple', async () => {
    const single = await createUser(ctx);
    const res = await http()
      .get('/v1/widgets/snapshot')
      .set(...auth(single))
      .expect(404);
    expect(res.body.error.code).toBe('COUPLE_NOT_FOUND');
  });
});
