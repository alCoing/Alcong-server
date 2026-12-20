import request from 'supertest';
import { auth, createCouple, createUser } from '../utils/factories';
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
