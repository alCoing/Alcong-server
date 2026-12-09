import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AccessTokenService } from '../../src/modules/auth/access-token.service';
import { TestContext } from './test-app';

export interface TestUser {
  userId: string;
  deviceId: string;
  accessToken: string;
  refreshToken: string;
  name: string;
  pushToken: string;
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
  const pushToken = opts.pushToken ?? `push-${randomUUID()}`;
  const res = await request(ctx.app.getHttpServer())
    .post('/v1/auth/login')
    .send({
      provider: opts.provider ?? 'KAKAO',
      token: `valid:${randomUUID()}:${name}`,
      device: {
        platform: opts.platform ?? 'IOS',
        pushToken,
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
    pushToken,
  };
}

/** 시계를 옮긴 뒤 만료된 access token 을 현재 시각 기준으로 다시 발급 */
export function renewTokens(ctx: TestContext, ...users: TestUser[]): void {
  const tokens = ctx.app.get(AccessTokenService);
  for (const user of users) {
    user.accessToken = tokens.sign({ userId: user.userId, deviceId: user.deviceId }).token;
  }
}

export function auth(user: TestUser): [string, string] {
  return ['Authorization', `Bearer ${user.accessToken}`];
}

export interface TestCouple {
  coupleId: string;
  /** 초대 코드를 만든 사람 */
  a: TestUser;
  /** 코드를 입력한 사람 */
  b: TestUser;
}

export interface CreateCoupleOptions {
  /** 사귄 날짜(YYYY-MM-DD). null 이면 입력하지 않음 */
  startedAt?: string | null;
}

/** 연결까지 완료된 두 사용자 */
export async function createCouple(
  ctx: TestContext,
  opts: CreateCoupleOptions = {},
): Promise<TestCouple> {
  const a = await createUser(ctx, { name: '민우' });
  const b = await createUser(ctx, { name: '지연', platform: 'ANDROID' });
  const http = () => request(ctx.app.getHttpServer());
  const code = await http()
    .post('/v1/couple/invite-codes')
    .set(...auth(a))
    .expect(201);
  const joined = await http()
    .post('/v1/couple/join')
    .set(...auth(b))
    .send({ code: code.body.code })
    .expect(201);
  const startedAt = opts.startedAt === undefined ? '2026-09-05' : opts.startedAt;
  if (startedAt) {
    await http()
      .patch('/v1/couple')
      .set(...auth(a))
      .send({ startedAt })
      .expect(200);
  }
  return { coupleId: joined.body.id, a, b };
}

/** presign 으로 업로드 키 발급 (가짜 스토리지에는 업로드된 것으로 기록) */
export async function uploadKey(
  ctx: TestContext,
  user: TestUser,
  purpose: 'DRAWING' | 'DRAWING_MONO' | 'STROKES' | 'PHOTO' | 'PROFILE' | 'COUPLE_PHOTO',
  contentType?: string,
): Promise<string> {
  const defaults: Record<string, string> = {
    DRAWING: 'image/png',
    DRAWING_MONO: 'image/png',
    STROKES: 'application/json',
  };
  const res = await request(ctx.app.getHttpServer())
    .post('/v1/uploads/presign')
    .set(...auth(user))
    .send({ purpose, contentType: contentType ?? defaults[purpose] ?? 'image/jpeg' })
    .expect(201);
  return res.body.key as string;
}

/** FREE 그림 보내기 */
export async function sendDrawing(
  ctx: TestContext,
  user: TestUser,
  kind: 'FREE' | 'LOCKSCREEN' = 'FREE',
): Promise<{ id: string; imageKey: string }> {
  const imageKey = await uploadKey(ctx, user, 'DRAWING');
  const strokesKey = await uploadKey(ctx, user, 'STROKES');
  const monoKey = kind === 'LOCKSCREEN' ? await uploadKey(ctx, user, 'DRAWING_MONO') : undefined;
  const res = await request(ctx.app.getHttpServer())
    .post('/v1/drawings')
    .set(...auth(user))
    .send({ kind, imageKey, strokesKey, monoKey, width: 1080, height: 1080 })
    .expect(201);
  return { id: res.body.id, imageKey };
}
