import request from 'supertest';
import { SchedulerService } from '../../src/modules/jobs/scheduler.service';
import { auth, createCouple, renewTokens } from '../utils/factories';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Scheduled jobs (e2e)', () => {
  let ctx: TestContext;
  let scheduler: SchedulerService;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
    scheduler = ctx.app.get(SchedulerService);
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
    ctx.clock.set('2026-12-10T03:00:00.000Z');
    ctx.push.clear();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('assigns topics at couple midnight, idempotently', async () => {
    await createCouple(ctx);
    await createCouple(ctx);
    ctx.clock.set('2026-12-10T15:00:30.000Z'); // KST 12-11 00:00
    await scheduler.tick();
    await scheduler.tick();
    const topics = await ctx.prisma.coupleTopic.findMany();
    expect(topics).toHaveLength(2);
    expect(topics.every((t) => t.localDate.toISOString().startsWith('2026-12-11'))).toBe(true);
  });

  it('sends TOPIC_ARRIVED at each user’s alarm time, once', async () => {
    const c = await createCouple(ctx);
    await http()
      .patch('/v1/me')
      .set(...auth(c.b))
      .send({ topicAlarmTime: '21:00' })
      .expect(200);

    ctx.clock.set('2026-12-11T00:05:00.000Z'); // KST 09:05
    await scheduler.tick();
    await scheduler.tick();
    expect(ctx.push.ofType('TOPIC_ARRIVED').map((p) => p.token)).toEqual([c.a.pushToken]);

    ctx.clock.set('2026-12-11T12:01:00.000Z'); // KST 21:01
    await scheduler.tick();
    expect(ctx.push.ofType('TOPIC_ARRIVED').map((p) => p.token)).toEqual([
      c.a.pushToken,
      c.b.pushToken,
    ]);
    expect(ctx.push.ofType('TOPIC_ARRIVED')[0].message.body).toMatch(/^오늘의 주제: /);
  });

  it('sends TOPIC_DEADLINE_SOON 2 hours before midnight only to those who have not submitted', async () => {
    const c = await createCouple(ctx);
    ctx.clock.set('2026-12-10T12:00:00.000Z'); // KST 21:00
    renewTokens(ctx, c.a);
    const imageKey = (
      await http()
        .post('/v1/uploads/presign')
        .set(...auth(c.a))
        .send({ purpose: 'DRAWING', contentType: 'image/png' })
    ).body.key;
    await http()
      .post('/v1/topics/today/entries')
      .set(...auth(c.a))
      .send({ drawing: { imageKey } })
      .expect(201);

    await scheduler.tick();
    expect(ctx.push.ofType('TOPIC_DEADLINE_SOON')).toHaveLength(0);

    ctx.clock.set('2026-12-10T13:00:10.000Z'); // KST 22:00
    await scheduler.tick();
    await scheduler.tick();
    expect(ctx.push.ofType('TOPIC_DEADLINE_SOON').map((p) => p.token)).toEqual([c.b.pushToken]);
  });

  it('sends ANNIVERSARY at 09:00 on the 100th day', async () => {
    const c = await createCouple(ctx, { startedAt: '2026-09-05' }); // 100일 = 12-13
    ctx.clock.set('2026-12-12T00:10:00.000Z');
    await scheduler.tick();
    expect(ctx.push.ofType('ANNIVERSARY')).toHaveLength(0);

    ctx.clock.set('2026-12-13T00:10:00.000Z'); // KST 12-13 09:10
    await scheduler.tick();
    await scheduler.tick();
    const sent = ctx.push.ofType('ANNIVERSARY');
    expect(sent.map((p) => p.token).sort()).toEqual([c.a.pushToken, c.b.pushToken].sort());
    expect(sent[0].message.title).toBe('오늘은 100일이에요');
  });

  it('sends PET_HUNGRY once a day when hunger reaches 70%', async () => {
    const c = await createCouple(ctx);
    await http()
      .post('/v1/pet/hatch')
      .set(...auth(c.a))
      .expect(201);
    await http()
      .patch('/v1/pet')
      .set(...auth(c.a))
      .send({ name: '콩떡' })
      .expect(200);
    await http()
      .patch('/v1/me/notification-prefs')
      .set(...auth(c.b))
      .send({ pet: false });

    ctx.clock.advanceHours(10); // 20 + 40 = 60
    await scheduler.checkPetHunger();
    expect(ctx.push.ofType('PET_HUNGRY')).toHaveLength(0);

    ctx.clock.advanceHours(3); // 72
    await scheduler.checkPetHunger();
    await scheduler.checkPetHunger();
    const sent = ctx.push.ofType('PET_HUNGRY');
    expect(sent.map((p) => p.token)).toEqual([c.a.pushToken]);
    expect(sent[0].message.title).toBe('콩떡이 배고파요');
  });
});
