import request from 'supertest';
import { TOPIC_SEEDS } from '../../src/config/topic';
import { TopicsService } from '../../src/modules/topics/topics.service';
import { auth, createCouple, renewTokens, TestCouple, uploadKey } from '../utils/factories';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Daily topic (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
    ctx.clock.set('2026-12-10T03:00:00.000Z'); // KST 2026-12-10 12:00
    ctx.push.clear();
  });

  afterAll(async () => {
    await ctx.close();
  });

  const entryBody = async (c: TestCouple, who: 'a' | 'b') => ({
    drawing: {
      imageKey: await uploadKey(ctx, c[who], 'DRAWING'),
      strokesKey: await uploadKey(ctx, c[who], 'STROKES'),
    },
  });
  const submit = async (c: TestCouple, who: 'a' | 'b') =>
    http()
      .post('/v1/topics/today/entries')
      .set(...auth(c[who]))
      .send(await entryBody(c, who));
  const goToKstDate = (date: string, time = '12:00', ...users: TestCouple['a'][]) => {
    const [h, m] = time.split(':').map(Number);
    const utc = new Date(`${date}T00:00:00.000Z`);
    utc.setUTCHours(h - 9, m);
    ctx.clock.set(utc);
    renewTokens(ctx, ...users);
  };

  it('assigns the same topic to both with a deadline at couple midnight', async () => {
    const c = await createCouple(ctx);
    const a = await http()
      .get('/v1/topics/today')
      .set(...auth(c.a))
      .expect(200);
    const b = await http()
      .get('/v1/topics/today')
      .set(...auth(c.b))
      .expect(200);
    expect(a.body).toMatchObject({
      id: b.body.id,
      localDate: '2026-12-10',
      title: expect.any(String),
      type: 'SOLO',
      deadlineAt: '2026-12-10T15:00:00.000Z',
      remainingSeconds: 12 * 3600,
      status: 'NOT_STARTED',
      myEntry: null,
      partner: { submitted: false, submittedAt: null },
      partnerDrawing: null,
    });
    expect(await ctx.prisma.coupleTopic.count()).toBe(1);
  });

  it('never repeats a topic until the pool is exhausted, then reuses the oldest', async () => {
    const c = await createCouple(ctx);
    const topics = ctx.app.get(TopicsService);
    const used: string[] = [];
    for (let i = 0; i < TOPIC_SEEDS.length + 1; i++) {
      const date = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
      const ct = await topics.ensureFor(c.coupleId, date);
      used.push(ct.topicId);
    }
    const pool = used.slice(0, TOPIC_SEEDS.length);
    expect(new Set(pool).size).toBe(TOPIC_SEEDS.length);
    expect(used[TOPIC_SEEDS.length]).toBe(used[0]);
  });

  it('assignment is idempotent under concurrency', async () => {
    const c = await createCouple(ctx);
    const topics = ctx.app.get(TopicsService);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => topics.ensureFor(c.coupleId, '2026-12-11')),
    );
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
  });

  it('shows MINE_ONLY after my submission and forbids editing', async () => {
    const c = await createCouple(ctx);
    const res = await submit(c, 'a');
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('MINE_ONLY');
    expect(res.body.myEntry.drawing.imageUrl).toEqual(expect.any(String));

    const again = await submit(c, 'a');
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('TOPIC_ALREADY_SUBMITTED');
  });

  it('pushes TOPIC_PARTNER_SUBMITTED to the partner', async () => {
    const c = await createCouple(ctx);
    await submit(c, 'a');
    expect(ctx.push.to(c.b.pushToken).map((m) => m.title)).toContain(
      '민우가 오늘의 주제를 그렸어요',
    );
  });

  it('on both submitted: reveal, +30 XP, streak bonus, streak 1, push to both', async () => {
    const c = await createCouple(ctx);
    await submit(c, 'a');
    await submit(c, 'b');

    const xp = await ctx.prisma.xpEvent.findMany({ orderBy: { kind: 'asc' } });
    expect(xp.filter((e) => e.kind === 'TOPIC_BOTH').map((e) => e.amount)).toEqual([30]);
    expect(xp.filter((e) => e.kind === 'STREAK_BONUS').map((e) => e.amount)).toEqual([5]);

    const couple = await http()
      .get('/v1/couple')
      .set(...auth(c.a))
      .expect(200);
    expect(couple.body.streak).toBe(1);
    expect(
      ctx.push
        .ofType('TOPIC_REVEALED')
        .map((p) => p.token)
        .sort(),
    ).toEqual([c.a.pushToken, c.b.pushToken].sort());
  });

  it('handles both submitting at the same time: one reveal, XP once', async () => {
    const c = await createCouple(ctx);
    const [bodyA, bodyB] = await Promise.all([entryBody(c, 'a'), entryBody(c, 'b')]);
    const results = await Promise.all([
      http()
        .post('/v1/topics/today/entries')
        .set(...auth(c.a))
        .send(bodyA),
      http()
        .post('/v1/topics/today/entries')
        .set(...auth(c.b))
        .send(bodyB),
    ]);
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(await ctx.prisma.xpEvent.count({ where: { kind: 'TOPIC_BOTH' } })).toBe(1);
    expect(ctx.push.ofType('TOPIC_REVEALED')).toHaveLength(2);
    const today = await http()
      .get('/v1/topics/today')
      .set(...auth(c.a))
      .expect(200);
    expect(today.body.status).toBe('BOTH');
  });

  it('continues the streak on consecutive days and resets after a missed day', async () => {
    const c = await createCouple(ctx);
    await submit(c, 'a');
    await submit(c, 'b');

    goToKstDate('2026-12-11', '12:00', c.a, c.b);
    await submit(c, 'a');
    await submit(c, 'b');
    let couple = await http()
      .get('/v1/couple')
      .set(...auth(c.a))
      .expect(200);
    expect(couple.body.streak).toBe(2);
    const bonus = await ctx.prisma.xpEvent.findMany({ where: { kind: 'STREAK_BONUS' } });
    expect(bonus.map((b) => b.amount).sort()).toEqual([10, 5]);

    // 12-12 건너뜀 → 12-13 에는 끊긴 상태
    goToKstDate('2026-12-13', '12:00', c.a, c.b);
    couple = await http()
      .get('/v1/couple')
      .set(...auth(c.a))
      .expect(200);
    expect(couple.body.streak).toBe(0);
    await submit(c, 'a');
    await submit(c, 'b');
    couple = await http()
      .get('/v1/couple')
      .set(...auth(c.a))
      .expect(200);
    expect(couple.body.streak).toBe(1);
  });

  it('after the deadline: a new topic, and yesterday shows EXPIRED_ONE with the solo drawing visible', async () => {
    const c = await createCouple(ctx);
    const first = await http()
      .get('/v1/topics/today')
      .set(...auth(c.a))
      .expect(200);
    await submit(c, 'b');

    goToKstDate('2026-12-11', '00:00', c.a, c.b);
    const today = await http()
      .get('/v1/topics/today')
      .set(...auth(c.a))
      .expect(200);
    expect(today.body.id).not.toBe(first.body.id);
    expect(today.body.status).toBe('NOT_STARTED');

    const detail = await http()
      .get('/v1/topics/history/2026-12-10')
      .set(...auth(c.a))
      .expect(200);
    expect(detail.body.status).toBe('EXPIRED_ONE');
    const partnerEntry = detail.body.entries.find(
      (e: { userId: string }) => e.userId === c.b.userId,
    );
    expect(partnerEntry.drawing.imageUrl).toEqual(expect.any(String));
    const mine = detail.body.entries.find((e: { userId: string }) => e.userId === c.a.userId);
    expect(mine).toMatchObject({ submitted: false, drawing: null });
  });

  it('EXPIRED_NONE when nobody submitted', async () => {
    const c = await createCouple(ctx);
    await http()
      .get('/v1/topics/today')
      .set(...auth(c.a))
      .expect(200);
    goToKstDate('2026-12-11', '09:00', c.a);
    const detail = await http()
      .get('/v1/topics/history/2026-12-10')
      .set(...auth(c.a))
      .expect(200);
    expect(detail.body.status).toBe('EXPIRED_NONE');
  });

  it('GET /topics/week returns Monday..Sunday statuses', async () => {
    const c = await createCouple(ctx);
    goToKstDate('2026-12-08', '12:00', c.a, c.b); // 화
    await submit(c, 'a');
    await submit(c, 'b');
    goToKstDate('2026-12-09', '12:00', c.a, c.b); // 수
    await submit(c, 'a');
    goToKstDate('2026-12-10', '12:00', c.a, c.b); // 목

    const res = await http()
      .get('/v1/topics/week')
      .set(...auth(c.a))
      .expect(200);
    expect(res.body.days.map((d: { date: string }) => d.date)).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
    ]);
    expect(res.body.days.map((d: { status: string }) => d.status)).toEqual([
      'NONE',
      'BOTH',
      'ONE',
      'NONE',
      'NONE',
      'NONE',
      'NONE',
    ]);
    expect(res.body.days[3].isToday).toBe(true);
  });

  it('GET /topics/history?month= lists days with topics', async () => {
    const c = await createCouple(ctx);
    goToKstDate('2026-12-01', '12:00', c.a, c.b);
    await submit(c, 'a');
    await submit(c, 'b');
    goToKstDate('2026-12-02', '12:00', c.a, c.b);
    await submit(c, 'b');
    goToKstDate('2026-12-03', '12:00', c.a, c.b);
    await http()
      .get('/v1/topics/today')
      .set(...auth(c.a))
      .expect(200);

    const res = await http()
      .get('/v1/topics/history?month=2026-12')
      .set(...auth(c.a))
      .expect(200);
    expect(res.body.days).toEqual([
      { date: '2026-12-01', status: 'BOTH', topicTitle: expect.any(String) },
      { date: '2026-12-02', status: 'ONE', topicTitle: expect.any(String) },
      { date: '2026-12-03', status: 'NONE', topicTitle: expect.any(String) },
    ]);
    await http()
      .get('/v1/topics/history?month=2026-13')
      .set(...auth(c.a))
      .expect(400);
  });

  it('hangs recently completed topics in the pet room frames', async () => {
    const c = await createCouple(ctx);
    await submit(c, 'a');
    await submit(c, 'b');
    await http()
      .post('/v1/pet/hatch')
      .set(...auth(c.a))
      .expect(201);
    const room = await http()
      .get('/v1/pet/room')
      .set(...auth(c.a))
      .expect(200);
    expect(room.body.frames.drawings).toEqual([
      { localDate: '2026-12-10', topicTitle: expect.any(String), imageUrls: expect.any(Array) },
    ]);
    expect(room.body.frames.drawings[0].imageUrls).toHaveLength(2);
  });

  it('returns 404 for history of other couples’ dates without topics', async () => {
    const c = await createCouple(ctx);
    await http()
      .get('/v1/topics/history/2026-11-01')
      .set(...auth(c.a))
      .expect(404);
  });
});
