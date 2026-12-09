import request from 'supertest';
import { auth, createCouple, createUser, sendDrawing, uploadKey } from '../utils/factories';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Home (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
    ctx.clock.set('2026-12-10T03:00:00.000Z');
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('GET /home aggregates names, D+N, anniversary, photo and the partner’s latest drawing', async () => {
    const { a, b } = await createCouple(ctx, { startedAt: '2026-09-05' });
    await http()
      .patch('/v1/couple/me')
      .set(...auth(a))
      .send({ nicknameForPartner: '자기' })
      .expect(200);
    const photoKey = await uploadKey(ctx, a, 'COUPLE_PHOTO');
    await http()
      .patch('/v1/couple')
      .set(...auth(a))
      .send({ photoKey })
      .expect(200);

    await sendDrawing(ctx, b);
    ctx.clock.advanceMinutes(1);
    const latest = await sendDrawing(ctx, b);
    await sendDrawing(ctx, a); // 내 그림은 "상대의 그림"에 안 나옴

    const res = await http()
      .get('/v1/home')
      .set(...auth(a))
      .expect(200);
    expect(res.body).toMatchObject({
      date: '2026-12-10',
      me: { id: a.userId, name: '민우' },
      partner: { id: b.userId, displayName: '자기' },
      dayCount: 97,
      streak: 0,
      nextAnniversary: { kind: 'DAYS', value: 100, daysLeft: 3 },
      couplePhotoUrl: expect.stringContaining(photoKey),
      partnerLatestDrawing: { id: latest.id, imageUrl: expect.stringContaining(latest.imageKey) },
    });
  });

  it('returns an empty partner drawing when none was sent', async () => {
    const { a } = await createCouple(ctx);
    const res = await http()
      .get('/v1/home')
      .set(...auth(a))
      .expect(200);
    expect(res.body.partnerLatestDrawing).toBeNull();
  });

  it('requires a couple', async () => {
    const user = await createUser(ctx);
    await http()
      .get('/v1/home')
      .set(...auth(user))
      .expect(404);
  });
});
