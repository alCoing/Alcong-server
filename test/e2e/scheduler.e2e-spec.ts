import request from 'supertest';
import { SchedulerService } from '../../src/modules/jobs/scheduler.service';
import { auth, createCouple } from '../utils/factories';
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

  it('does not send ANNIVERSARY when the toggle is off or the couple has no start date', async () => {
    const c = await createCouple(ctx, { startedAt: '2026-09-05' });
    await http()
      .patch('/v1/me/notification-prefs')
      .set(...auth(c.b))
      .send({ anniversary: false })
      .expect(200);
    await createCouple(ctx, { startedAt: null });
    ctx.clock.set('2026-12-13T00:10:00.000Z');
    await scheduler.tick();
    expect(ctx.push.ofType('ANNIVERSARY').map((p) => p.token)).toEqual([c.a.pushToken]);
  });
});
