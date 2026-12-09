import request from 'supertest';
import { auth, createCouple, createUser, renewTokens } from '../utils/factories';
import { settle, socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Mood (e2e)', () => {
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

  it('sets today mood and notifies partner and my other devices', async () => {
    const c = await createCouple(ctx);
    const partner = await socketClient(ctx, c.b.accessToken);
    const myOther = await socketClient(ctx, c.a.accessToken);
    const partnerEvent = partner.next('mood:updated');
    const myEvent = myOther.next('mood:updated');

    const res = await http()
      .put('/v1/moods/today')
      .set(...auth(c.a))
      .send({ mood: 'GOOD' })
      .expect(200);
    expect(res.body).toEqual({ date: '2026-12-10', mood: 'GOOD', updatedAt: expect.any(String) });

    expect(await partnerEvent).toEqual({ userId: c.a.userId, mood: 'GOOD', date: '2026-12-10' });
    expect(await myEvent).toEqual({ userId: c.a.userId, mood: 'GOOD', date: '2026-12-10' });
    partner.close();
    myOther.close();
  });

  it('can be changed on the same day (one row per user per day)', async () => {
    const c = await createCouple(ctx);
    await http()
      .put('/v1/moods/today')
      .set(...auth(c.a))
      .send({ mood: 'GOOD' })
      .expect(200);
    await http()
      .put('/v1/moods/today')
      .set(...auth(c.a))
      .send({ mood: 'TIRED' })
      .expect(200);

    const rows = await ctx.prisma.moodEntry.findMany({ where: { userId: c.a.userId } });
    expect(rows).toHaveLength(1);
    expect(rows[0].mood).toBe('TIRED');
  });

  it('shows both moods on /home and resets at couple midnight', async () => {
    const c = await createCouple(ctx);
    let home = await http()
      .get('/v1/home')
      .set(...auth(c.a))
      .expect(200);
    expect(home.body.moods).toEqual({ me: null, partner: null });

    await http()
      .put('/v1/moods/today')
      .set(...auth(c.b))
      .send({ mood: 'FLUTTER' })
      .expect(200);
    home = await http()
      .get('/v1/home')
      .set(...auth(c.a))
      .expect(200);
    expect(home.body.moods).toEqual({ me: null, partner: 'FLUTTER' });

    // KST 23:59 는 아직 같은 날
    ctx.clock.set('2026-12-10T14:59:00.000Z');
    renewTokens(ctx, c.a);
    home = await http()
      .get('/v1/home')
      .set(...auth(c.a))
      .expect(200);
    expect(home.body.moods.partner).toBe('FLUTTER');

    // KST 자정이 지나면 새 날
    ctx.clock.set('2026-12-10T15:00:00.000Z');
    renewTokens(ctx, c.a);
    home = await http()
      .get('/v1/home')
      .set(...auth(c.a))
      .expect(200);
    expect(home.body.moods).toEqual({ me: null, partner: null });
  });

  it('rejects unknown mood values', async () => {
    const c = await createCouple(ctx);
    const res = await http()
      .put('/v1/moods/today')
      .set(...auth(c.a))
      .send({ mood: 'HUNGRY' })
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('requires a couple and does not leak to other couples', async () => {
    const single = await createUser(ctx);
    const res = await http()
      .put('/v1/moods/today')
      .set(...auth(single))
      .send({ mood: 'GOOD' })
      .expect(404);
    expect(res.body.error.code).toBe('COUPLE_NOT_FOUND');

    const c1 = await createCouple(ctx);
    const c2 = await createCouple(ctx);
    const stranger = await socketClient(ctx, c2.a.accessToken);
    await http()
      .put('/v1/moods/today')
      .set(...auth(c1.a))
      .send({ mood: 'SAD' })
      .expect(200);
    await settle();
    expect(stranger.received('mood:updated')).toHaveLength(0);
    stranger.close();
  });
});
