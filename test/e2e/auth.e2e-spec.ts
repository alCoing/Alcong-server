import request from 'supertest';
import { auth, createUser } from '../utils/factories';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Auth (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const login = (token: string, provider = 'KAKAO') =>
    http()
      .post('/v1/auth/login')
      .send({ provider, token, device: { platform: 'ANDROID', pushToken: 'push-1' } });

  describe('POST /auth/login', () => {
    it('creates a user on first login and returns tokens, user, onboardingState', async () => {
      const res = await login('valid:kakao-1:민우').expect(201);
      expect(res.body).toEqual({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
        accessTokenExpiresAt: expect.any(String),
        user: expect.objectContaining({ id: expect.any(String), name: '민우' }),
        onboardingState: 'NEED_COUPLE',
      });
      expect(await ctx.prisma.user.count()).toBe(1);
      expect(await ctx.prisma.notificationPref.count()).toBe(1);
    });

    it('reuses the same user for the same (provider, providerUserId)', async () => {
      const a = await login('valid:same-id:a').expect(201);
      const b = await login('valid:same-id:b').expect(201);
      expect(b.body.user.id).toBe(a.body.user.id);
      expect(await ctx.prisma.user.count()).toBe(1);
    });

    it('treats the same id from another provider as a different user', async () => {
      const a = await login('valid:x', 'KAKAO').expect(201);
      const b = await login('valid:x', 'GOOGLE').expect(201);
      expect(b.body.user.id).not.toBe(a.body.user.id);
    });

    it('rejects an invalid social token', async () => {
      const res = await login('bogus').expect(401);
      expect(res.body.error.code).toBe('INVALID_SOCIAL_TOKEN');
    });

    it('validates the body', async () => {
      const res = await http()
        .post('/v1/auth/login')
        .send({ provider: 'NAVER', token: 'x', device: { platform: 'IOS' } })
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('stores refresh tokens only as hashes', async () => {
      const res = await login('valid:hash-check').expect(201);
      const stored = await ctx.prisma.refreshToken.findFirstOrThrow();
      expect(stored.tokenHash).not.toBe(res.body.refreshToken);
      expect(stored.tokenHash).not.toContain(res.body.refreshToken);
    });
  });

  describe('POST /auth/refresh', () => {
    it('rotates the refresh token', async () => {
      const user = await createUser(ctx);
      const res = await http()
        .post('/v1/auth/refresh')
        .send({ refreshToken: user.refreshToken })
        .expect(201);
      expect(res.body.refreshToken).not.toBe(user.refreshToken);
      await http().get('/v1/me').set('Authorization', `Bearer ${res.body.accessToken}`).expect(200);

      // 새 토큰으로 다시 회전 가능
      await http()
        .post('/v1/auth/refresh')
        .send({ refreshToken: res.body.refreshToken })
        .expect(201);
    });

    it('revokes every session of the user when an old refresh token is reused', async () => {
      const user = await createUser(ctx);
      const rotated = await http()
        .post('/v1/auth/refresh')
        .send({ refreshToken: user.refreshToken })
        .expect(201);

      const reuse = await http()
        .post('/v1/auth/refresh')
        .send({ refreshToken: user.refreshToken })
        .expect(401);
      expect(reuse.body.error.code).toBe('REFRESH_TOKEN_REUSED');

      // 정상적으로 회전된 토큰도 폐기됨
      const after = await http()
        .post('/v1/auth/refresh')
        .send({ refreshToken: rotated.body.refreshToken })
        .expect(401);
      expect(after.body.error.code).toBe('REFRESH_TOKEN_REUSED');
    });

    it('rejects unknown and expired refresh tokens', async () => {
      const user = await createUser(ctx);
      const unknown = await http()
        .post('/v1/auth/refresh')
        .send({ refreshToken: 'nope' })
        .expect(401);
      expect(unknown.body.error.code).toBe('INVALID_REFRESH_TOKEN');

      ctx.clock.advanceDays(31);
      const expired = await http()
        .post('/v1/auth/refresh')
        .send({ refreshToken: user.refreshToken })
        .expect(401);
      expect(expired.body.error.code).toBe('INVALID_REFRESH_TOKEN');
      ctx.clock.advanceDays(-31);
    });
  });

  describe('access token', () => {
    it('requires a bearer token', async () => {
      const res = await http().get('/v1/me').expect(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('expires after 15 minutes', async () => {
      const user = await createUser(ctx);
      ctx.clock.advanceMinutes(16);
      await http()
        .get('/v1/me')
        .set(...auth(user))
        .expect(401);
      ctx.clock.advanceMinutes(-16);
    });
  });

  describe('POST /auth/logout', () => {
    it('revokes the device refresh token and deactivates its push token', async () => {
      const user = await createUser(ctx);
      await http()
        .post('/v1/auth/logout')
        .set(...auth(user))
        .expect(204);

      await http().post('/v1/auth/refresh').send({ refreshToken: user.refreshToken }).expect(401);
      const device = await ctx.prisma.device.findUniqueOrThrow({ where: { id: user.deviceId } });
      expect(device.active).toBe(false);
    });

    it('keeps other devices signed in', async () => {
      await login('valid:multi').expect(201);
      const second = await login('valid:multi').expect(201);
      const first = await login('valid:multi').expect(201);
      await http()
        .post('/v1/auth/logout')
        .set('Authorization', `Bearer ${first.body.accessToken}`)
        .expect(204);
      await http()
        .post('/v1/auth/refresh')
        .send({ refreshToken: second.body.refreshToken })
        .expect(201);
    });
  });
});
