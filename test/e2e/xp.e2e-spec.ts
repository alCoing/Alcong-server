import request from 'supertest';
import { XpKind } from '../../src/config/xp';
import { XpService } from '../../src/modules/xp/xp.service';
import { auth, createCouple, renewTokens, sendDrawing, TestCouple } from '../utils/factories';
import { socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('XP (e2e)', () => {
  let ctx: TestContext;
  let xp: XpService;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
    xp = ctx.app.get(XpService);
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
    ctx.clock.set('2026-12-10T03:00:00.000Z');
  });

  afterAll(async () => {
    await ctx.close();
  });

  const pet = async (c: TestCouple) =>
    (
      await http()
        .get('/v1/pet')
        .set(...auth(c.a))
    ).body;
  const hatch = (c: TestCouple) =>
    http()
      .post('/v1/pet/hatch')
      .set(...auth(c.a))
      .expect(201);

  it('gives +10 for sending a drawing and emits xp:gained', async () => {
    const c = await createCouple(ctx);
    const socketA = await socketClient(ctx, c.a.accessToken);
    const gained = socketA.next('xp:gained');
    await sendDrawing(ctx, c.a);
    expect(await gained).toEqual({ kind: 'DRAWING_SENT', amount: 10, todayTotal: 10 });
    socketA.close();
    expect((await pet(c)).exp).toBe(10);
  });

  it('gives +10 once when both are active on the same day', async () => {
    const c = await createCouple(ctx);
    await sendDrawing(ctx, c.a);
    await sendDrawing(ctx, c.b);
    await sendDrawing(ctx, c.a);
    const kinds = await ctx.prisma.xpEvent.groupBy({ by: ['kind'], _sum: { amount: true } });
    expect(kinds).toEqual(
      expect.arrayContaining([
        { kind: 'DRAWING_SENT', _sum: { amount: 30 } },
        { kind: 'BOTH_ACTIVE', _sum: { amount: 10 } },
      ]),
    );
  });

  it('caps daily XP at 150 and resets at couple midnight', async () => {
    const c = await createCouple(ctx);
    for (let i = 0; i < 16; i++) await sendDrawing(ctx, c.a);
    const capped = await pet(c);
    expect(capped.today.xpEarned).toBe(150);
    expect(capped.level).toBe(2); // 150 → Lv.2, 50 이월
    expect(capped.exp).toBe(50);

    ctx.clock.set('2026-12-10T15:00:01.000Z'); // KST 다음 날
    renewTokens(ctx, c.a);
    await sendDrawing(ctx, c.a);
    expect((await pet(c)).today.xpEarned).toBe(10);
  });

  it('gives a partial amount when the cap is almost reached', async () => {
    const c = await createCouple(ctx);
    for (let i = 0; i < 14; i++) await sendDrawing(ctx, c.a); // 140
    const granted = await xp.grant({
      coupleId: c.coupleId,
      kind: XpKind.TOPIC_BOTH,
      refId: 'topic-1',
    });
    expect(granted).toBe(10);
  });

  it('never grants the same event twice', async () => {
    const c = await createCouple(ctx);
    const results = await Promise.all(
      Array.from({ length: 3 }, () =>
        xp.grant({ coupleId: c.coupleId, kind: XpKind.TOPIC_BOTH, refId: 'topic-1' }),
      ),
    );
    expect(results.sort()).toEqual([0, 0, 30]);
    expect(await ctx.prisma.xpEvent.count({ where: { kind: 'TOPIC_BOTH' } })).toBe(1);
  });

  it('limits chat XP to 5 times a day', async () => {
    const c = await createCouple(ctx);
    const granted: number[] = [];
    for (let i = 0; i < 7; i++) {
      granted.push(
        await xp.grant({
          coupleId: c.coupleId,
          kind: XpKind.CHAT,
          refId: `msg-${i}`,
          userId: c.a.userId,
        }),
      );
    }
    expect(granted).toEqual([2, 2, 2, 2, 2, 0, 0]);
  });

  it('feed and pet give XP', async () => {
    const c = await createCouple(ctx);
    await hatch(c);
    await http()
      .post('/v1/pet/feed')
      .set(...auth(c.a))
      .expect(201);
    await http()
      .post('/v1/pet/pet')
      .set(...auth(c.a))
      .expect(201);
    expect((await pet(c)).today.xpEarned).toBe(3);
  });

  it('carries over extra XP on level up and becomes ADULT at Lv.5', async () => {
    const c = await createCouple(ctx);
    await hatch(c);
    await ctx.prisma.pet.update({
      where: { coupleId: c.coupleId },
      data: { level: 3, exp: 95 },
    });
    await sendDrawing(ctx, c.a); // +10
    let state = await pet(c);
    expect(state).toMatchObject({ level: 4, exp: 5, stage: 'BABY' });

    await ctx.prisma.pet.update({ where: { coupleId: c.coupleId }, data: { exp: 99 } });
    const socketB = await socketClient(ctx, c.b.accessToken);
    const updated = socketB.next<{ stage: string; level: number }>('pet:updated');
    await http()
      .post('/v1/pet/pet')
      .set(...auth(c.a))
      .expect(201); // +1
    state = await pet(c);
    expect(state).toMatchObject({ level: 5, exp: 0, stage: 'ADULT', nextStage: null });
    expect(await updated).toMatchObject({ level: 5, stage: 'ADULT' });
    socketB.close();
  });

  it('keeps XP earned while still an egg and sets the stage on hatch', async () => {
    const c = await createCouple(ctx);
    await ctx.prisma.pet.update({ where: { coupleId: c.coupleId }, data: { level: 5 } });
    const res = await hatch(c);
    expect(res.body.stage).toBe('ADULT');
  });
});
