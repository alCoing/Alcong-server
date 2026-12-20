import request from 'supertest';
import { auth, createCouple, createUser } from '../utils/factories';
import { settle, socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

interface Presence {
  userId: string;
  online: boolean;
}

describe('Presence (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
    ctx.push.clear();
    ctx.clock.set('2026-12-10T03:00:00.000Z');
  });

  afterAll(async () => {
    await ctx.close();
  });

  const offline = (userId: string): Presence => ({ userId, online: false });
  const online = (userId: string): Presence => ({ userId, online: true });

  it('sends partner presence on connect and online/offline changes', async () => {
    const c = await createCouple(ctx);

    // 상대가 없을 때 접속하면 상대는 오프라인
    const a = await socketClient(ctx, c.a.accessToken);
    expect(await a.first<Presence>('presence:update')).toEqual(offline(c.b.userId));

    // 상대가 접속하면 나에게 online, 상대는 접속 직후 내 상태를 받는다
    const aSeesB = a.next<Presence>('presence:update');
    const b = await socketClient(ctx, c.b.accessToken);
    expect(await aSeesB).toEqual(online(c.b.userId));
    expect(await b.first<Presence>('presence:update')).toEqual(online(c.a.userId));

    // 상대가 나가면 offline
    const aSeesLeave = a.next<Presence>('presence:update');
    b.close();
    expect(await aSeesLeave).toEqual(offline(c.b.userId));
    a.close();
  });

  it('stays online while the partner has another device connected', async () => {
    const c = await createCouple(ctx);
    const a = await socketClient(ctx, c.a.accessToken);
    await a.first('presence:update');
    const b1 = await socketClient(ctx, c.b.accessToken);
    const b2 = await socketClient(ctx, c.b.accessToken);
    await settle();
    const before = a.received('presence:update').length;

    b1.close();
    await settle();
    const after = a.received('presence:update').slice(before) as Presence[];
    expect(after.every((p) => p.online)).toBe(true);

    const leave = a.next<Presence>('presence:update');
    b2.close();
    expect(await leave).toEqual(offline(c.b.userId));
    a.close();
  });

  it('does not leak presence to other couples', async () => {
    const c1 = await createCouple(ctx);
    const c2 = await createCouple(ctx);
    const stranger = await socketClient(ctx, c2.a.accessToken);
    await stranger.first('presence:update');
    await settle();
    const before = stranger.received('presence:update').length;

    const b = await socketClient(ctx, c1.b.accessToken);
    await settle();
    b.close();
    await settle();
    expect(stranger.received('presence:update')).toHaveLength(before);
    stranger.close();
  });

  it('reflects a couple connected after the socket was opened', async () => {
    const a = await createUser(ctx, { name: '민우' });
    const b = await createUser(ctx, { name: '지연' });
    const sa = await socketClient(ctx, a.accessToken);
    await settle();
    expect(sa.received('presence:update')).toHaveLength(0);

    const code = await http()
      .post('/v1/couple/invite-codes')
      .set(...auth(a))
      .expect(201);
    await http()
      .post('/v1/couple/join')
      .set(...auth(b))
      .send({ code: code.body.code })
      .expect(201);

    // 커플 연결 전 접속한 소켓도 이후 presence 를 받는다
    const seen = sa.next<Presence>('presence:update');
    const sb = await socketClient(ctx, b.accessToken);
    expect(await seen).toEqual(online(b.userId));
    sb.close();
    sa.close();
  });
});
