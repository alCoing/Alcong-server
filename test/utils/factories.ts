import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { TestContext } from './test-app';

export interface TestUser {
  userId: string;
  deviceId: string;
  accessToken: string;
  refreshToken: string;
  name: string;
}

export interface CreateUserOptions {
  name?: string;
  provider?: 'KAKAO' | 'APPLE' | 'GOOGLE';
  platform?: 'IOS' | 'ANDROID';
  pushToken?: string;
  screenWidth?: number;
  screenHeight?: number;
}

/** 가짜 소셜 로그인으로 사용자 생성 + 토큰 발급 */
export async function createUser(
  ctx: TestContext,
  opts: CreateUserOptions = {},
): Promise<TestUser> {
  const name = opts.name ?? `user-${randomUUID().slice(0, 6)}`;
  const res = await request(ctx.app.getHttpServer())
    .post('/v1/auth/login')
    .send({
      provider: opts.provider ?? 'KAKAO',
      token: `valid:${randomUUID()}:${name}`,
      device: {
        platform: opts.platform ?? 'IOS',
        pushToken: opts.pushToken ?? `push-${randomUUID()}`,
        screenWidth: opts.screenWidth,
        screenHeight: opts.screenHeight,
      },
    })
    .expect(201);
  const me = await request(ctx.app.getHttpServer())
    .get('/v1/me')
    .set('Authorization', `Bearer ${res.body.accessToken}`)
    .expect(200);
  return {
    userId: res.body.user.id,
    deviceId: me.body.deviceId,
    accessToken: res.body.accessToken,
    refreshToken: res.body.refreshToken,
    name,
  };
}

export function auth(user: TestUser): [string, string] {
  return ['Authorization', `Bearer ${user.accessToken}`];
}
