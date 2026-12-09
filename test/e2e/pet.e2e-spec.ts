import request from 'supertest';
import { auth, createCouple, renewTokens, TestCouple } from '../utils/factories';
import { socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Pet (e2e)', () => {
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

  const hatch = async (c: TestCouple) =>
    http()
      .post('/v1/pet/hatch')
      .set(...auth(c.a))
      .expect(201);

  it('creates an egg right after the couple connects', async () => {
    const c = await createCouple(ctx);
    const res = await http()
      .get('/v1/pet')
      .set(...auth(c.a))
      .expect(200);
    expect(res.body).toMatchObject({
      stage: 'EGG',
      species: null,
      name: null,
      level: 1,
      exp: 0,
      expPerLevel: 100,
      today: { feeds: 0, feedLimit: 3, pets: 0, petLimit: 5, xpEarned: 0, xpCap: 150 },
      nextStage: { stage: 'ADULT', level: 5 },
    });
  });

  it('hatches with the MET_DATE strategy and notifies both', async () => {
    // 사귄 날의 일(day) 5 → 5 % 3 = 2 → KONGKONG
    const c = await createCouple(ctx, { startedAt: '2026-09-05' });
    const socketB = await socketClient(ctx, c.b.accessToken);
    const updated = socketB.next<{ stage: string }>('pet:updated');

    const res = await hatch(c);
    expect(res.body).toMatchObject({ stage: 'BABY', species: 'KONGKONG' });
    expect((await updated).stage).toBe('BABY');
    socketB.close();

    const again = await http()
      .post('/v1/pet/hatch')
      .set(...auth(c.b))
      .expect(409);
    expect(again.body.error.code).toBe('PET_ALREADY_HATCHED');
  });

  it('maps day % 3 to species', async () => {
    for (const [startedAt, species] of [
      ['2026-09-03', 'ALKONG'],
      ['2026-09-04', 'DALKONG'],
    ]) {
      await resetState(ctx.prisma, ctx.redis);
      const c = await createCouple(ctx, { startedAt });
      expect((await hatch(c)).body.species).toBe(species);
    }
  });

  it('lets only one of two concurrent hatch requests win', async () => {
    const c = await createCouple(ctx);
    const results = await Promise.all([
      http()
        .post('/v1/pet/hatch')
        .set(...auth(c.a)),
      http()
        .post('/v1/pet/hatch')
        .set(...auth(c.b)),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('requires the couple start date before hatching', async () => {
    const c = await createCouple(ctx, { startedAt: null });
    const res = await http()
      .post('/v1/pet/hatch')
      .set(...auth(c.a))
      .expect(400);
    expect(res.body.error.code).toBe('COUPLE_INFO_REQUIRED');
  });

  it('names the pet (max 8) and completes onboarding', async () => {
    const c = await createCouple(ctx);
    const egg = await http()
      .patch('/v1/pet')
      .set(...auth(c.a))
      .send({ name: '콩떡' })
      .expect(400);
    expect(egg.body.error.code).toBe('PET_NOT_HATCHED');

    await hatch(c);
    await http()
      .patch('/v1/pet')
      .set(...auth(c.a))
      .send({ name: '123456789' })
      .expect(400);
    await http()
      .patch('/v1/pet')
      .set(...auth(c.a))
      .send({ name: '콩떡' })
      .expect(200);

    const pet = await http()
      .get('/v1/pet')
      .set(...auth(c.b))
      .expect(200);
    expect(pet.body.name).toBe('콩떡');
    for (const user of [c.a, c.b]) {
      const me = await http()
        .get('/v1/me')
        .set(...auth(user))
        .expect(200);
      expect(me.body.onboardingState).toBe('DONE');
    }
  });

  it('computes hunger and affection lazily from elapsed time', async () => {
    const c = await createCouple(ctx);
    await hatch(c);
    ctx.clock.advanceHours(5);
    renewTokens(ctx, c.a);
    const res = await http()
      .get('/v1/pet')
      .set(...auth(c.a))
      .expect(200);
    expect(res.body.hunger).toBe(40); // 20 + 4×5
    expect(res.body.affection).toBe(45); // 50 − 1×5

    ctx.clock.advanceHours(100);
    renewTokens(ctx, c.a);
    const capped = await http()
      .get('/v1/pet')
      .set(...auth(c.a))
      .expect(200);
    expect(capped.body.hunger).toBe(100);
    expect(capped.body.affection).toBe(0);
  });

  it('feed lowers hunger, limited to 3 per day, resets at couple midnight', async () => {
    const c = await createCouple(ctx);
    await hatch(c);
    ctx.clock.advanceHours(10); // hunger 60
    renewTokens(ctx, c.a, c.b);

    const first = await http()
      .post('/v1/pet/feed')
      .set(...auth(c.a))
      .expect(201);
    expect(first.body.hunger).toBe(35);
    expect(first.body.today.feeds).toBe(1);
    await http()
      .post('/v1/pet/feed')
      .set(...auth(c.b))
      .expect(201);
    const third = await http()
      .post('/v1/pet/feed')
      .set(...auth(c.a))
      .expect(201);
    expect(third.body.hunger).toBe(0);

    const limit = await http()
      .post('/v1/pet/feed')
      .set(...auth(c.b))
      .expect(429);
    expect(limit.body.error.code).toBe('DAILY_LIMIT_REACHED');

    // KST 자정(UTC 15:00) 직후 리셋
    ctx.clock.set('2026-12-10T15:00:01.000Z');
    renewTokens(ctx, c.a);
    await http()
      .post('/v1/pet/feed')
      .set(...auth(c.a))
      .expect(201);
  });

  it('pet raises affection, limited to 5 per day', async () => {
    const c = await createCouple(ctx);
    await hatch(c);
    for (let i = 1; i <= 5; i++) {
      const res = await http()
        .post('/v1/pet/pet')
        .set(...auth(c.a))
        .expect(201);
      expect(res.body.affection).toBe(50 + 5 * i);
    }
    await http()
      .post('/v1/pet/pet')
      .set(...auth(c.a))
      .expect(429);
  });

  it('counts concurrent feeds atomically', async () => {
    const c = await createCouple(ctx);
    await hatch(c);
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        http()
          .post('/v1/pet/feed')
          .set(...auth(i % 2 ? c.a : c.b)),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(3);
    expect(results.filter((r) => r.status === 429)).toHaveLength(3);
  });

  it('rejects actions on an egg', async () => {
    const c = await createCouple(ctx);
    const res = await http()
      .post('/v1/pet/feed')
      .set(...auth(c.a))
      .expect(400);
    expect(res.body.error.code).toBe('PET_NOT_HATCHED');
  });

  it('returns the XP rules from config', async () => {
    const c = await createCouple(ctx);
    const res = await http()
      .get('/v1/pet/xp-rules')
      .set(...auth(c.a))
      .expect(200);
    expect(res.body.dailyCap).toBe(150);
    expect(res.body.rules).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'TOPIC_BOTH', amount: 30 }),
        expect.objectContaining({ kind: 'CHAT', amount: 2 }),
      ]),
    );
  });

  it('room: unlocks items by level and toggles placement', async () => {
    const c = await createCouple(ctx);
    await hatch(c);
    const room = await http()
      .get('/v1/pet/room')
      .set(...auth(c.a))
      .expect(200);
    expect(room.body.frames).toEqual({ count: 1, drawings: [] });
    const rug = room.body.items.find((i: { id: string }) => i.id === 'ROUND_RUG');
    const sofa = room.body.items.find((i: { id: string }) => i.id === 'SMALL_SOFA');
    expect(rug).toMatchObject({ unlocked: true, placed: false, name: '동그란 러그' });
    expect(sofa).toMatchObject({ unlocked: false, unlockLevel: 3 });

    await http()
      .patch('/v1/pet/room/items/ROUND_RUG')
      .set(...auth(c.a))
      .send({ placed: true })
      .expect(200);
    const locked = await http()
      .patch('/v1/pet/room/items/SMALL_SOFA')
      .set(...auth(c.a))
      .send({ placed: true })
      .expect(403);
    expect(locked.body.error.code).toBe('ROOM_ITEM_LOCKED');
    await http()
      .patch('/v1/pet/room/items/NOPE')
      .set(...auth(c.a))
      .send({ placed: true })
      .expect(404);

    const after = await http()
      .get('/v1/pet/room')
      .set(...auth(c.b))
      .expect(200);
    expect(after.body.items.find((i: { id: string }) => i.id === 'ROUND_RUG').placed).toBe(true);
  });
});
