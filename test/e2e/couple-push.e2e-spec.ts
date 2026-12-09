import request from 'supertest';
import { auth, createCouple, createUser } from '../utils/factories';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Couple push notifications (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
    ctx.push.clear();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('pushes COUPLE_CONNECTED to the code creator', async () => {
    const a = await createUser(ctx, { name: '민우' });
    const b = await createUser(ctx, { name: '지연' });
    const code = await http()
      .post('/v1/couple/invite-codes')
      .set(...auth(a))
      .expect(201);
    await http()
      .post('/v1/couple/join')
      .set(...auth(b))
      .send({ code: code.body.code })
      .expect(201);
    expect(ctx.push.to(a.pushToken)).toEqual([
      expect.objectContaining({ title: '지연과 연결됐어요' }),
    ]);
  });

  it('pushes COUPLE_DISCONNECTED to the partner only', async () => {
    const { a, b } = await createCouple(ctx);
    ctx.push.clear();
    await http()
      .delete('/v1/couple')
      .set(...auth(a))
      .expect(204);
    expect(ctx.push.ofType('COUPLE_DISCONNECTED').map((p) => p.token)).toEqual([b.pushToken]);
  });

  it('pushes PARTNER_DELETED when the partner deletes the account', async () => {
    const { a, b } = await createCouple(ctx);
    ctx.push.clear();
    await http()
      .delete('/v1/me')
      .set(...auth(a))
      .expect(204);
    expect(ctx.push.ofType('PARTNER_DELETED').map((p) => p.token)).toEqual([b.pushToken]);
  });
});
