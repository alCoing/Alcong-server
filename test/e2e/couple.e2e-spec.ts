import request from 'supertest';
import { auth, createCouple, createUser, renewTokens } from '../utils/factories';
import { settle, socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Couple (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
    ctx.clock.set('2026-12-10T03:00:00.000Z'); // KST 2026-12-10 12:00
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('GET /couple returns partner, D+N, next anniversary', async () => {
    const { a, b } = await createCouple(ctx, { startedAt: '2026-09-05' });
    const res = await http()
      .get('/v1/couple')
      .set(...auth(a))
      .expect(200);
    expect(res.body).toMatchObject({
      partner: { id: b.userId, name: '지연', displayName: '지연' },
      nicknameForPartner: null,
      startedAt: '2026-09-05',
      dayCount: 97,
      nextAnniversary: { kind: 'DAYS', value: 100, date: '2026-12-13', daysLeft: 3 },
      streak: 0,
      timezone: 'Asia/Seoul',
      photoKey: null,
    });
  });

  it('computes D+N in the couple timezone, not UTC', async () => {
    const { a } = await createCouple(ctx, { startedAt: '2026-09-05' });
    ctx.clock.set('2026-12-10T15:30:00.000Z'); // UTC 12-10, KST 12-11
    renewTokens(ctx, a);
    const res = await http()
      .get('/v1/couple')
      .set(...auth(a))
      .expect(200);
    expect(res.body.dayCount).toBe(98);
  });

  it('PATCH /couple sets startedAt for both and notifies the partner', async () => {
    const { a, b } = await createCouple(ctx, { startedAt: null });
    const socketB = await socketClient(ctx, b.accessToken);
    const updated = socketB.next<{ startedAt: string }>('couple:updated');

    await http()
      .patch('/v1/couple')
      .set(...auth(a))
      .send({ startedAt: '2026-01-01' })
      .expect(200);
    expect((await updated).startedAt).toBe('2026-01-01');
    socketB.close();

    const res = await http()
      .get('/v1/couple')
      .set(...auth(b))
      .expect(200);
    expect(res.body.startedAt).toBe('2026-01-01');
    const me = await http()
      .get('/v1/me')
      .set(...auth(b))
      .expect(200);
    expect(me.body.onboardingState).toBe('NEED_PET');
  });

  it('rejects a future startedAt (couple timezone)', async () => {
    const { a } = await createCouple(ctx, { startedAt: null });
    const res = await http()
      .patch('/v1/couple')
      .set(...auth(a))
      .send({ startedAt: '2026-12-11' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_START_DATE');
    await http()
      .patch('/v1/couple')
      .set(...auth(a))
      .send({ startedAt: '2026-12-10' })
      .expect(200);
  });

  it('PATCH /couple/me stores a per-user nickname (max 10)', async () => {
    const { a, b } = await createCouple(ctx);
    await http()
      .patch('/v1/couple/me')
      .set(...auth(a))
      .send({ nicknameForPartner: '자기' })
      .expect(200);

    const fromA = await http()
      .get('/v1/couple')
      .set(...auth(a))
      .expect(200);
    expect(fromA.body.partner.displayName).toBe('자기');
    expect(fromA.body.nicknameForPartner).toBe('자기');

    // 상대 화면에는 영향 없음
    const fromB = await http()
      .get('/v1/couple')
      .set(...auth(b))
      .expect(200);
    expect(fromB.body.partner.displayName).toBe('민우');

    await http()
      .patch('/v1/couple/me')
      .set(...auth(a))
      .send({ nicknameForPartner: '12345678901' })
      .expect(400);

    // 비우면 상대 이름
    await http()
      .patch('/v1/couple/me')
      .set(...auth(a))
      .send({ nicknameForPartner: '' })
      .expect(200);
    const cleared = await http()
      .get('/v1/couple')
      .set(...auth(a))
      .expect(200);
    expect(cleared.body.partner.displayName).toBe('지연');
  });

  it('GET /couple/partner-device returns the partner platform and screen size', async () => {
    const a = await createUser(ctx);
    const b = await createUser(ctx, { platform: 'ANDROID', screenWidth: 1080, screenHeight: 2400 });
    const code = await http()
      .post('/v1/couple/invite-codes')
      .set(...auth(a))
      .expect(201);
    await http()
      .post('/v1/couple/join')
      .set(...auth(b))
      .send({ code: code.body.code })
      .expect(201);

    const res = await http()
      .get('/v1/couple/partner-device')
      .set(...auth(a))
      .expect(200);
    expect(res.body).toEqual({ platform: 'ANDROID', screenWidth: 1080, screenHeight: 2400 });
  });

  it('returns 404 for couple resources when not coupled', async () => {
    const user = await createUser(ctx);
    const res = await http()
      .get('/v1/couple')
      .set(...auth(user))
      .expect(404);
    expect(res.body.error.code).toBe('COUPLE_NOT_FOUND');
    await http()
      .patch('/v1/couple')
      .set(...auth(user))
      .send({ startedAt: '2026-01-01' })
      .expect(404);
  });

  it('DELETE /couple disconnects both, keeps data 30 days, notifies the partner', async () => {
    const { coupleId, a, b } = await createCouple(ctx);
    const socketB = await socketClient(ctx, b.accessToken);
    const disconnected = socketB.next('couple:disconnected');

    await http()
      .delete('/v1/couple')
      .set(...auth(a))
      .expect(204);
    await disconnected;

    const couple = await ctx.prisma.couple.findUniqueOrThrow({ where: { id: coupleId } });
    expect(couple.status).toBe('DISCONNECTED');
    expect(couple.purgeAfter?.toISOString()).toBe('2027-01-09T03:00:00.000Z');

    for (const user of [a, b]) {
      await http()
        .get('/v1/couple')
        .set(...auth(user))
        .expect(404);
      const me = await http()
        .get('/v1/me')
        .set(...auth(user))
        .expect(200);
      expect(me.body.onboardingState).toBe('NEED_COUPLE');
    }

    // 소켓도 커플 방에서 빠짐
    socketB.socket.emit('noop');
    await settle();
    socketB.close();

    // 다시 다른 사람과 연결 가능
    const c = await createUser(ctx);
    const code = await http()
      .post('/v1/couple/invite-codes')
      .set(...auth(c))
      .expect(201);
    await http()
      .post('/v1/couple/join')
      .set(...auth(a))
      .send({ code: code.body.code })
      .expect(201);
  });

  it('DELETE /me disconnects the couple and notifies the partner', async () => {
    const { coupleId, a, b } = await createCouple(ctx);
    const socketB = await socketClient(ctx, b.accessToken);
    const disconnected = socketB.next('couple:disconnected');

    await http()
      .delete('/v1/me')
      .set(...auth(a))
      .expect(204);
    expect(await disconnected).toMatchObject({ reason: 'PARTNER_DELETED' });
    socketB.close();

    const couple = await ctx.prisma.couple.findUniqueOrThrow({ where: { id: coupleId } });
    expect(couple.status).toBe('DISCONNECTED');
    const me = await http()
      .get('/v1/me')
      .set(...auth(b))
      .expect(200);
    expect(me.body.onboardingState).toBe('NEED_COUPLE');
  });

  it('GET /me includes a couple summary', async () => {
    const { coupleId, a } = await createCouple(ctx);
    const me = await http()
      .get('/v1/me')
      .set(...auth(a))
      .expect(200);
    expect(me.body.couple).toMatchObject({
      id: coupleId,
      partnerDisplayName: '지연',
      dayCount: 97,
    });
  });

  it('rejects socket connections without a valid token', async () => {
    await expect(socketClient(ctx, 'nope')).rejects.toThrow();
  });
});
