import request from 'supertest';
import { auth, createCouple, sendDrawing, uploadKey } from '../utils/factories';
import { socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Drawings (e2e)', () => {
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

  it('POST /drawings saves a FREE drawing, emits drawing:received and pushes to the partner', async () => {
    const { a, b } = await createCouple(ctx);
    const socketB = await socketClient(ctx, b.accessToken);
    const received = socketB.next<{ id: string; imageUrl: string }>('drawing:received');

    const imageKey = await uploadKey(ctx, a, 'DRAWING');
    const strokesKey = await uploadKey(ctx, a, 'STROKES');
    const res = await http()
      .post('/v1/drawings')
      .set(...auth(a))
      .send({ kind: 'FREE', imageKey, strokesKey, width: 1080, height: 1350 })
      .expect(201);
    expect(res.body).toMatchObject({
      id: expect.any(String),
      kind: 'FREE',
      authorId: a.userId,
      imageUrl: expect.stringContaining(imageKey),
      strokesUrl: expect.stringContaining(strokesKey),
      monoUrl: null,
      width: 1080,
      height: 1350,
    });

    const event = await received;
    expect(event.id).toBe(res.body.id);
    socketB.close();

    const pushes = ctx.push.to(b.pushToken);
    expect(pushes).toHaveLength(1);
    expect(pushes[0]).toMatchObject({
      title: '민우가 그림을 보냈어요',
      data: { type: 'DRAWING_RECEIVED', drawingId: res.body.id },
    });
    expect(ctx.push.to(a.pushToken).filter((m) => m.data.type === 'DRAWING_RECEIVED')).toEqual([]);
  });

  it('uses the recipient’s nickname in push text', async () => {
    const { a, b } = await createCouple(ctx);
    await http()
      .patch('/v1/couple/me')
      .set(...auth(b))
      .send({ nicknameForPartner: '자기' })
      .expect(200);
    await sendDrawing(ctx, a);
    expect(ctx.push.to(b.pushToken)[0].title).toBe('자기가 그림을 보냈어요');
  });

  it('respects the drawing notification toggle', async () => {
    const { a, b } = await createCouple(ctx);
    await http()
      .patch('/v1/me/notification-prefs')
      .set(...auth(b))
      .send({ drawing: false })
      .expect(200);
    await sendDrawing(ctx, a);
    expect(ctx.push.to(b.pushToken)).toHaveLength(0);
  });

  it('deactivates invalid push tokens', async () => {
    const { a, b } = await createCouple(ctx);
    ctx.push.invalidTokens.add(b.pushToken);
    await sendDrawing(ctx, a);
    const device = await ctx.prisma.device.findUniqueOrThrow({ where: { id: b.deviceId } });
    expect(device.pushToken).toBeNull();
  });

  it('LOCKSCREEN requires a mono image', async () => {
    const { a, b } = await createCouple(ctx);
    const imageKey = await uploadKey(ctx, a, 'DRAWING');
    const res = await http()
      .post('/v1/drawings')
      .set(...auth(a))
      .send({ kind: 'LOCKSCREEN', imageKey, width: 300, height: 100 })
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');

    const drawing = await sendDrawing(ctx, a, 'LOCKSCREEN');
    const detail = await http()
      .get(`/v1/drawings/${drawing.id}`)
      .set(...auth(b))
      .expect(200);
    expect(detail.body.monoUrl).toMatch(/-mono\.png/);
    expect(ctx.push.to(b.pushToken).at(-1)?.data.type).toBe('LOCKSCREEN_RECEIVED');
  });

  it('rejects keys of another user or couple and kinds other than FREE/LOCKSCREEN', async () => {
    const one = await createCouple(ctx);
    const two = await createCouple(ctx);
    const otherCoupleKey = await uploadKey(ctx, two.a, 'DRAWING');
    const partnerKey = await uploadKey(ctx, one.b, 'DRAWING');

    for (const imageKey of [otherCoupleKey, partnerKey, 'couples/x/drawings/guess.png']) {
      const res = await http()
        .post('/v1/drawings')
        .set(...auth(one.a))
        .send({ kind: 'FREE', imageKey, width: 10, height: 10 })
        .expect(400);
      expect(res.body.error.code).toBe('INVALID_UPLOAD_KEY');
    }

    const imageKey = await uploadKey(ctx, one.a, 'DRAWING');
    await http()
      .post('/v1/drawings')
      .set(...auth(one.a))
      .send({ kind: 'TOPIC', imageKey, width: 10, height: 10 })
      .expect(400);
  });

  it('GET /drawings paginates with a cursor and filters by from=partner|me', async () => {
    const { a, b } = await createCouple(ctx);
    const mine: string[] = [];
    for (let i = 0; i < 3; i++) {
      mine.push((await sendDrawing(ctx, a)).id);
      ctx.clock.advanceMinutes(1);
    }
    const theirs = (await sendDrawing(ctx, b)).id;

    const page1 = await http()
      .get('/v1/drawings?from=me&limit=2')
      .set(...auth(a))
      .expect(200);
    expect(page1.body.items.map((d: { id: string }) => d.id)).toEqual([mine[2], mine[1]]);
    expect(page1.body.nextCursor).toBe(mine[1]);

    const page2 = await http()
      .get(`/v1/drawings?from=me&limit=2&cursor=${page1.body.nextCursor}`)
      .set(...auth(a))
      .expect(200);
    expect(page2.body.items.map((d: { id: string }) => d.id)).toEqual([mine[0]]);
    expect(page2.body.nextCursor).toBeNull();

    const fromPartner = await http()
      .get('/v1/drawings?from=partner')
      .set(...auth(a))
      .expect(200);
    expect(fromPartner.body.items.map((d: { id: string }) => d.id)).toEqual([theirs]);

    const all = await http()
      .get('/v1/drawings?kind=FREE')
      .set(...auth(a))
      .expect(200);
    expect(all.body.items).toHaveLength(4);
  });

  it('hides other couples’ drawings with 404', async () => {
    const one = await createCouple(ctx);
    const two = await createCouple(ctx);
    const drawing = await sendDrawing(ctx, one.a);
    const res = await http()
      .get(`/v1/drawings/${drawing.id}`)
      .set(...auth(two.a))
      .expect(404);
    expect(res.body.error.code).toBe('DRAWING_NOT_FOUND');
    const list = await http()
      .get('/v1/drawings')
      .set(...auth(two.a))
      .expect(200);
    expect(list.body.items).toHaveLength(0);
  });
});
