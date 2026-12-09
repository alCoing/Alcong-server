import request from 'supertest';
import {
  auth,
  createCouple,
  createUser,
  sendDrawing,
  TestCouple,
  uploadKey,
} from '../utils/factories';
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

  const submitTopic = async (c: TestCouple, who: 'a' | 'b') => {
    const user = c[who];
    const imageKey = await uploadKey(ctx, user, 'DRAWING');
    await http()
      .post('/v1/topics/today/entries')
      .set(...auth(user))
      .send({ drawing: { imageKey, width: 1080, height: 1080 } })
      .expect(201);
    return imageKey;
  };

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
      partnerDrawing: null,
      partnerLockscreen: null,
      todayTopic: {
        title: expect.any(String),
        status: 'NOT_STARTED',
        mySubmitted: false,
        partnerSubmitted: false,
        deadlineAt: '2026-12-10T15:00:00.000Z',
        partnerDrawingUrl: null,
      },
      pet: {
        name: null,
        species: null,
        stage: 'EGG',
        hunger: expect.any(Number),
        affection: expect.any(Number),
      },
    });
  });

  it('shows the latest partner drawings and nickname', async () => {
    const c = await createCouple(ctx);
    await http()
      .patch('/v1/couple/me')
      .set(...auth(c.a))
      .send({ nicknameForPartner: '자기' })
      .expect(200);
    await sendDrawing(ctx, c.b);
    ctx.clock.advanceMinutes(1);
    const latest = await sendDrawing(ctx, c.b);
    const lock = await sendDrawing(ctx, c.b, 'LOCKSCREEN');
    // 내가 보낸 그림은 내 위젯에 안 나온다
    await sendDrawing(ctx, c.a);

    const res = await http()
      .get('/v1/widgets/snapshot')
      .set(...auth(c.a))
      .expect(200);
    expect(res.body.partner.displayName).toBe('자기');
    expect(res.body.partnerDrawing).toEqual({
      id: latest.id,
      imageUrl: expect.stringContaining(latest.imageKey),
      createdAt: '2026-12-10T03:01:00.000Z',
    });
    expect(res.body.partnerLockscreen).toEqual({
      id: lock.id,
      imageUrl: expect.stringContaining(lock.imageKey),
      monoUrl: expect.any(String),
      createdAt: '2026-12-10T03:01:00.000Z',
    });

    const mine = await http()
      .get('/v1/widgets/snapshot')
      .set(...auth(c.b))
      .expect(200);
    expect(mine.body.partnerDrawing).not.toBeNull();
    expect(mine.body.partnerLockscreen).toBeNull();
  });

  it('shows the partner topic drawing only after both submitted', async () => {
    const c = await createCouple(ctx);
    const partnerKey = await submitTopic(c, 'b');
    let res = await http()
      .get('/v1/widgets/snapshot')
      .set(...auth(c.a))
      .expect(200);
    expect(res.body.todayTopic).toMatchObject({
      status: 'PARTNER_ONLY',
      mySubmitted: false,
      partnerSubmitted: true,
      partnerDrawingUrl: null,
    });
    expect(JSON.stringify(res.body)).not.toContain(partnerKey);

    await submitTopic(c, 'a');
    res = await http()
      .get('/v1/widgets/snapshot')
      .set(...auth(c.a))
      .expect(200);
    expect(res.body.todayTopic.status).toBe('BOTH');
    expect(res.body.todayTopic.partnerDrawingUrl).toEqual(expect.stringContaining(partnerKey));
  });

  it('shows the pet after hatching', async () => {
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
    const res = await http()
      .get('/v1/widgets/snapshot')
      .set(...auth(c.b))
      .expect(200);
    expect(res.body.pet).toMatchObject({ name: '콩떡', species: expect.any(String) });
    expect(res.body.pet.stage).not.toBe('EGG');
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
