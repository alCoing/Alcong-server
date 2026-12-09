import request from 'supertest';
import { auth, createCouple, TestCouple, uploadKey } from '../utils/factories';
import { settle, socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

/**
 * 동시 공개 보안 규칙: 둘 다 제출하기 전에는 상대 그림의 URL/키/스트로크를
 * 어떤 응답·소켓 이벤트에도 넣지 않는다.
 */
describe('Topic reveal secrecy (e2e)', () => {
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

  const submit = async (c: TestCouple, who: 'a' | 'b') => {
    const user = c[who];
    const imageKey = await uploadKey(ctx, user, 'DRAWING');
    const strokesKey = await uploadKey(ctx, user, 'STROKES');
    const res = await http()
      .post('/v1/topics/today/entries')
      .set(...auth(user))
      .send({ drawing: { imageKey, strokesKey, width: 1080, height: 1080 } })
      .expect(201);
    const entry = await ctx.prisma.topicEntry.findFirstOrThrow({ where: { userId: user.userId } });
    return { imageKey, strokesKey, drawingId: entry.drawingId, res };
  };

  it('never leaks the partner drawing before both submit', async () => {
    const c = await createCouple(ctx);
    const socketA = await socketClient(ctx, c.a.accessToken);
    const partnerSubmitted = socketA.next<Record<string, unknown>>('topic:partner_submitted');

    const secret = await submit(c, 'b');
    const secrets = [secret.imageKey, secret.strokesKey, secret.drawingId];
    const assertClean = (payload: unknown) => {
      const json = JSON.stringify(payload);
      for (const s of secrets) expect(json).not.toContain(s);
    };

    // 소켓: 제출 시각만
    const event = await partnerSubmitted;
    expect(Object.keys(event)).toEqual(['submittedAt']);
    await settle();
    expect(socketA.received('topic:revealed')).toHaveLength(0);
    for (const [, payloads] of Object.entries({ all: socketA.received('drawing:received') })) {
      assertClean(payloads);
    }
    socketA.close();

    // /topics/today
    const today = await http()
      .get('/v1/topics/today')
      .set(...auth(c.a))
      .expect(200);
    expect(today.body.status).toBe('PARTNER_ONLY');
    expect(today.body.partner).toEqual({ submitted: true, submittedAt: expect.any(String) });
    expect(today.body.partnerDrawing).toBeNull();
    assertClean(today.body);

    // /home
    const home = await http()
      .get('/v1/home')
      .set(...auth(c.a))
      .expect(200);
    expect(home.body.todayTopic).toMatchObject({ status: 'PARTNER_ONLY', partnerSubmitted: true });
    assertClean(home.body);

    // /widgets/snapshot
    const widget = await http()
      .get('/v1/widgets/snapshot')
      .set(...auth(c.a))
      .expect(200);
    expect(widget.body.todayTopic).toMatchObject({
      status: 'PARTNER_ONLY',
      partnerSubmitted: true,
      partnerDrawingUrl: null,
    });
    assertClean(widget.body);

    // 기록·그림 API 로도 우회 불가
    const detail = await http()
      .get(`/v1/topics/history/${today.body.localDate}`)
      .set(...auth(c.a))
      .expect(200);
    assertClean(detail.body);
    const month = await http()
      .get('/v1/topics/history?month=2026-12')
      .set(...auth(c.a))
      .expect(200);
    assertClean(month.body);
    const week = await http()
      .get('/v1/topics/week')
      .set(...auth(c.a))
      .expect(200);
    assertClean(week.body);
    await http()
      .get(`/v1/drawings/${secret.drawingId}`)
      .set(...auth(c.a))
      .expect(404);
    const list = await http()
      .get('/v1/drawings')
      .set(...auth(c.a))
      .expect(200);
    assertClean(list.body);
    const room = await http()
      .get('/v1/pet/room')
      .set(...auth(c.a))
      .expect(200);
    assertClean(room.body);

    // 푸시에도 없음
    for (const push of ctx.push.sent) assertClean(push.message);
  });

  it('reveals both drawings once both have submitted', async () => {
    const c = await createCouple(ctx);
    const socketA = await socketClient(ctx, c.a.accessToken);
    const socketB = await socketClient(ctx, c.b.accessToken);
    const revealedA = socketA.next<{ drawings: { authorId: string; imageUrl: string }[] }>(
      'topic:revealed',
    );
    const revealedB = socketB.next('topic:revealed');

    const first = await submit(c, 'b');
    await submit(c, 'a');

    const event = await revealedA;
    await revealedB;
    expect(event.drawings.map((d) => d.authorId).sort()).toEqual([c.a.userId, c.b.userId].sort());
    expect(JSON.stringify(event)).toContain(first.imageKey);
    socketA.close();
    socketB.close();

    const today = await http()
      .get('/v1/topics/today')
      .set(...auth(c.a))
      .expect(200);
    expect(today.body.status).toBe('BOTH');
    expect(today.body.partnerDrawing.imageUrl).toContain(first.imageKey);
    await http()
      .get(`/v1/drawings/${first.drawingId}`)
      .set(...auth(c.a))
      .expect(200);
  });
});
