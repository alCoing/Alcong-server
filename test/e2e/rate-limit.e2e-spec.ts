import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { RATE_LIMITS, SOCKET_EVENTS_PER_SECOND } from '../../src/config/rate-limit';
import { auth, createCouple, createUser, renewTokens } from '../utils/factories';
import { socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Rate limits (e2e)', () => {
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

  const login = () =>
    http()
      .post('/v1/auth/login')
      .send({
        provider: 'KAKAO',
        token: `valid:${randomUUID()}:user`,
        device: { platform: 'IOS' },
      });

  it('limits login attempts per IP and resets in the next window', async () => {
    const { limit, windowSeconds } = RATE_LIMITS.login;
    for (let i = 0; i < limit; i++) await login().expect(201);
    const blocked = await login().expect(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(blocked.body.error.details.retryAfterSeconds).toBeLessThanOrEqual(windowSeconds);

    ctx.clock.advance(windowSeconds * 1000);
    await login().expect(201);
  });

  it('limits token refresh per IP', async () => {
    const user = await createUser(ctx);
    const { limit } = RATE_LIMITS.refresh;
    let token = user.refreshToken;
    for (let i = 0; i < limit; i++) {
      const res = await http().post('/v1/auth/refresh').send({ refreshToken: token }).expect(201);
      token = res.body.refreshToken;
    }
    const blocked = await http().post('/v1/auth/refresh').send({ refreshToken: token }).expect(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS');
  });

  it('limits chat sending per user across REST and socket', async () => {
    const c = await createCouple(ctx);
    const { limit, windowSeconds } = RATE_LIMITS.chatSend;
    const send = () =>
      http()
        .post('/v1/chat/messages')
        .set(...auth(c.a))
        .send({ clientMessageId: randomUUID(), type: 'TEXT', text: 'hi' });
    for (let i = 0; i < limit - 1; i++) await send().expect(201);

    const s = await socketClient(ctx, c.a.accessToken);
    const last = await s.emit('chat:send', {
      clientMessageId: randomUUID(),
      type: 'TEXT',
      text: 'hi',
    });
    expect(last.ok).toBe(true);
    const blocked = await s.emit('chat:send', {
      clientMessageId: randomUUID(),
      type: 'TEXT',
      text: 'hi',
    });
    expect(blocked).toMatchObject({ ok: false, error: { code: 'TOO_MANY_REQUESTS' } });
    const rest = await send().expect(429);
    expect(rest.body.error.code).toBe('TOO_MANY_REQUESTS');

    // 상대는 영향 없음
    await http()
      .post('/v1/chat/messages')
      .set(...auth(c.b))
      .send({ clientMessageId: randomUUID(), type: 'TEXT', text: 'hi' })
      .expect(201);

    ctx.clock.advance(windowSeconds * 1000);
    renewTokens(ctx, c.a);
    await http()
      .post('/v1/chat/messages')
      .set(...auth(c.a))
      .send({ clientMessageId: randomUUID(), type: 'TEXT', text: 'hi' })
      .expect(201);
    s.close();
  });

  it('limits location uploads and photo registrations per user', async () => {
    const c = await createCouple(ctx);
    const missing = randomUUID();
    const cases = [
      {
        name: 'locationUpload' as const,
        call: () =>
          http()
            .post(`/v1/dates/${missing}/locations`)
            .set(...auth(c.a))
            .send({
              points: [
                {
                  clientPointId: randomUUID(),
                  lat: 37.5,
                  lng: 127,
                  accuracy: 5,
                  recordedAt: '2026-12-10T03:00:00.000Z',
                },
              ],
            }),
      },
      {
        name: 'datePhoto' as const,
        call: () =>
          http()
            .post(`/v1/dates/${missing}/photos`)
            .set(...auth(c.a))
            .send({ clientAssetId: randomUUID(), key: 'k', takenAt: '2026-12-10T03:00:00.000Z' }),
      },
    ];
    for (const { name, call } of cases) {
      // 없는 데이트라도 횟수는 센다 (404 를 이용한 탐색도 제한)
      for (let i = 0; i < RATE_LIMITS[name].limit; i++) await call().expect(404);
      const blocked = await call().expect(429);
      expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS');
    }
  });

  it('limits socket events per connection', async () => {
    const c = await createCouple(ctx);
    const s = await socketClient(ctx, c.a.accessToken);
    const results = await Promise.all(
      Array.from({ length: SOCKET_EVENTS_PER_SECOND + 5 }, () => s.emit('chat:typing')),
    );
    const limited = results.filter((r) => !r.ok);
    expect(limited).toHaveLength(5);
    expect(limited[0].error?.code).toBe('TOO_MANY_REQUESTS');

    // 다른 연결은 따로 센다
    const other = await socketClient(ctx, c.a.accessToken);
    expect(await other.emit('chat:typing')).toEqual({ ok: true });

    ctx.clock.advance(1000);
    expect(await s.emit('chat:typing')).toEqual({ ok: true });
    s.close();
    other.close();
  });
});
