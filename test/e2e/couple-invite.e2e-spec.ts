import request from 'supertest';
import { auth, createUser, renewTokens, TestUser } from '../utils/factories';
import { socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Couple invite (e2e)', () => {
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

  const createCode = async (user: TestUser): Promise<string> => {
    const res = await http()
      .post('/v1/couple/invite-codes')
      .set(...auth(user))
      .expect(201);
    return res.body.code as string;
  };
  const join = (user: TestUser, code: string) =>
    http()
      .post('/v1/couple/join')
      .set(...auth(user))
      .send({ code });

  it('creates a 6-char code without confusing characters, valid 24h', async () => {
    const user = await createUser(ctx);
    const res = await http()
      .post('/v1/couple/invite-codes')
      .set(...auth(user))
      .expect(201);
    expect(res.body.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(new Date(res.body.expiresAt).toISOString()).toBe('2026-12-11T03:00:00.000Z');
  });

  it('keeps only one active code per user', async () => {
    const user = await createUser(ctx);
    const first = await createCode(user);
    const second = await createCode(user);
    expect(second).not.toBe(first);

    const current = await http()
      .get('/v1/couple/invite-codes/current')
      .set(...auth(user))
      .expect(200);
    expect(current.body.code).toBe(second);

    const other = await createUser(ctx);
    const res = await join(other, first).expect(404);
    expect(res.body.error.code).toBe('CODE_NOT_FOUND');
  });

  it('returns 404 when there is no active code', async () => {
    const user = await createUser(ctx);
    await http()
      .get('/v1/couple/invite-codes/current')
      .set(...auth(user))
      .expect(404);
  });

  it('connects two users and notifies the code creator in realtime', async () => {
    const a = await createUser(ctx, { name: '민우' });
    const b = await createUser(ctx, { name: '지연' });
    const code = await createCode(a);
    const socketA = await socketClient(ctx, a.accessToken);
    const connected = socketA.next<{ id: string; partner: { id: string } }>('couple:connected');

    const res = await join(b, code).expect(201);
    expect(res.body.partner).toMatchObject({ id: a.userId, displayName: '민우' });

    const event = await connected;
    expect(event.id).toBe(res.body.id);
    expect(event.partner.id).toBe(b.userId);
    socketA.close();

    const me = await http()
      .get('/v1/me')
      .set(...auth(b))
      .expect(200);
    expect(me.body.onboardingState).toBe('NEED_COUPLE_INFO');
  });

  it('rejects an expired code', async () => {
    const a = await createUser(ctx);
    const b = await createUser(ctx);
    const code = await createCode(a);
    ctx.clock.advanceHours(24);
    renewTokens(ctx, b);
    const res = await join(b, code).expect(410);
    expect(res.body.error.code).toBe('CODE_EXPIRED');
    expect(res.body.error.details).toMatchObject({ failedAttempts: 1, maxAttempts: 5 });
  });

  it('rejects my own code', async () => {
    const a = await createUser(ctx);
    const code = await createCode(a);
    const res = await join(a, code).expect(400);
    expect(res.body.error.code).toBe('CODE_OWN');
  });

  it('locks for 1 minute after 5 consecutive failures and reports attempts', async () => {
    const a = await createUser(ctx);
    const b = await createUser(ctx);
    const code = await createCode(a);

    for (let i = 1; i <= 5; i++) {
      const res = await join(b, 'ZZZZZZ').expect(404);
      expect(res.body.error.details).toMatchObject({
        failedAttempts: i,
        maxAttempts: 5,
        remainingAttempts: 5 - i,
      });
    }

    const locked = await join(b, code).expect(429);
    expect(locked.body.error.code).toBe('INVITE_LOCKED');
    expect(locked.body.error.details.retryAfterSeconds).toBe(60);

    ctx.clock.advance(61_000);
    await join(b, code).expect(201);
  });

  it('resets the failure count after a success', async () => {
    const a = await createUser(ctx);
    const b = await createUser(ctx);
    for (let i = 0; i < 4; i++) await join(b, 'ZZZZZZ').expect(404);
    await join(b, await createCode(a)).expect(201);
    expect(await ctx.redis.exists(`invite:fail:${b.userId}`)).toBe(0);
  });

  it('rejects when either user is already coupled', async () => {
    const a = await createUser(ctx);
    const b = await createUser(ctx);
    const c = await createUser(ctx);
    const codeA = await createCode(a);
    const codeC = await createCode(c);
    await join(b, codeA).expect(201);

    // 내가 이미 연결됨
    const mine = await join(b, codeC).expect(409);
    expect(mine.body.error.code).toBe('ALREADY_COUPLED');

    // 상대가 이미 연결됨
    const d = await createUser(ctx);
    const codeA2 = await http()
      .post('/v1/couple/invite-codes')
      .set(...auth(a))
      .expect(409);
    expect(codeA2.body.error.code).toBe('ALREADY_COUPLED');
    const theirs = await join(d, codeA).expect(409);
    expect(theirs.body.error.code).toBe('ALREADY_COUPLED');
  });

  it('lets only one of two users who enter the same code at the same time connect', async () => {
    const a = await createUser(ctx);
    const b = await createUser(ctx);
    const c = await createUser(ctx);
    const code = await createCode(a);

    const results = await Promise.all([join(b, code), join(c, code)]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    expect(await ctx.prisma.couple.count()).toBe(1);
    expect(await ctx.prisma.coupleMember.count({ where: { active: true } })).toBe(2);
  });

  it('handles two users entering each other’s codes at the same time', async () => {
    const a = await createUser(ctx);
    const b = await createUser(ctx);
    const codeA = await createCode(a);
    const codeB = await createCode(b);

    const results = await Promise.all([join(b, codeA), join(a, codeB)]);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await ctx.prisma.couple.count()).toBe(1);
  });

  it('validates the code format', async () => {
    const a = await createUser(ctx);
    await join(a, 'abc').expect(400);
  });
});
