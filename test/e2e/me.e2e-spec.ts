import request from 'supertest';
import { auth, createUser } from '../utils/factories';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Me (e2e)', () => {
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

  it('GET /me returns profile and onboarding state', async () => {
    const user = await createUser(ctx, { name: '민우' });
    const res = await http()
      .get('/v1/me')
      .set(...auth(user))
      .expect(200);
    expect(res.body).toMatchObject({
      id: user.userId,
      name: '민우',
      timezone: 'Asia/Seoul',
      topicAlarmTime: '09:00',
      onboardingState: 'NEED_COUPLE',
      deviceId: user.deviceId,
      providers: ['KAKAO'],
    });
  });

  it('GET /me shows the social login provider (설정 "로그인")', async () => {
    const user = await createUser(ctx, { provider: 'GOOGLE' });
    const res = await http()
      .get('/v1/me')
      .set(...auth(user))
      .expect(200);
    expect(res.body.providers).toEqual(['GOOGLE']);
  });

  it('PATCH /me updates profile fields', async () => {
    const user = await createUser(ctx);
    const res = await http()
      .patch('/v1/me')
      .set(...auth(user))
      .send({ name: '콩', timezone: 'America/New_York', topicAlarmTime: '21:30' })
      .expect(200);
    expect(res.body).toMatchObject({
      name: '콩',
      timezone: 'America/New_York',
      topicAlarmTime: '21:30',
    });
  });

  it('PATCH /me rejects invalid timezone and alarm time', async () => {
    const user = await createUser(ctx);
    await http()
      .patch('/v1/me')
      .set(...auth(user))
      .send({ timezone: 'Mars/Base' })
      .expect(400);
    await http()
      .patch('/v1/me')
      .set(...auth(user))
      .send({ topicAlarmTime: '25:00' })
      .expect(400);
    await http()
      .patch('/v1/me')
      .set(...auth(user))
      .send({ name: '' })
      .expect(400);
  });

  it('PUT /me/devices/current updates push token and screen size', async () => {
    const user = await createUser(ctx);
    await http()
      .put('/v1/me/devices/current')
      .set(...auth(user))
      .send({ pushToken: 'new-token', screenWidth: 1179, screenHeight: 2556, appVersion: '1.2.0' })
      .expect(200);
    const device = await ctx.prisma.device.findUniqueOrThrow({ where: { id: user.deviceId } });
    expect(device).toMatchObject({
      pushToken: 'new-token',
      screenWidth: 1179,
      screenHeight: 2556,
      appVersion: '1.2.0',
      active: true,
    });
  });

  it('moves a push token to the latest device that registers it', async () => {
    const a = await createUser(ctx, { pushToken: 'shared' });
    const b = await createUser(ctx);
    await http()
      .put('/v1/me/devices/current')
      .set(...auth(b))
      .send({ pushToken: 'shared' })
      .expect(200);
    const old = await ctx.prisma.device.findUniqueOrThrow({ where: { id: a.deviceId } });
    expect(old.pushToken).toBeNull();
  });

  it('GET/PATCH /me/notification-prefs', async () => {
    const user = await createUser(ctx);
    const initial = await http()
      .get('/v1/me/notification-prefs')
      .set(...auth(user))
      .expect(200);
    expect(initial.body).toEqual({
      drawing: true,
      chat: true,
      topic: true,
      partnerDrawing: true,
      pet: true,
      anniversary: true,
      coupleEvents: true,
    });
    const res = await http()
      .patch('/v1/me/notification-prefs')
      .set(...auth(user))
      .send({ chat: false, pet: false })
      .expect(200);
    expect(res.body).toMatchObject({ chat: false, pet: false, drawing: true });
  });

  it('DELETE /me deletes the account and its data immediately', async () => {
    const user = await createUser(ctx);
    await http()
      .delete('/v1/me')
      .set(...auth(user))
      .expect(204);
    expect(await ctx.prisma.user.count()).toBe(0);
    expect(await ctx.prisma.device.count()).toBe(0);
    expect(await ctx.prisma.refreshToken.count()).toBe(0);
    expect(await ctx.prisma.authIdentity.count()).toBe(0);
    // 남은 access token 도 무효
    await http()
      .get('/v1/me')
      .set(...auth(user))
      .expect(401);
  });
});
