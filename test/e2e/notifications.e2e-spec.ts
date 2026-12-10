import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { auth, createCouple, sendDrawing } from '../utils/factories';
import { socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

interface Item {
  id: string;
  type: string;
  title: string;
  body: string;
  deeplink: string | null;
  read: boolean;
  createdAt: string;
}

describe('Notifications (e2e)', () => {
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

  it('lists in-app notifications newest first with the nickname I chose', async () => {
    const c = await createCouple(ctx);
    await http()
      .patch('/v1/couple/me')
      .set(...auth(c.b))
      .send({ nicknameForPartner: '자기' })
      .expect(200);

    const first = await sendDrawing(ctx, c.a);
    ctx.clock.advanceMinutes(1);
    const lock = await sendDrawing(ctx, c.a, 'LOCKSCREEN');

    const res = await http()
      .get('/v1/notifications')
      .set(...auth(c.b))
      .expect(200);
    const items = res.body.items as Item[];
    expect(items.map((n) => n.type)).toEqual(['LOCKSCREEN_RECEIVED', 'DRAWING_RECEIVED']);
    expect(items[1]).toEqual({
      id: expect.any(String),
      type: 'DRAWING_RECEIVED',
      title: '자기가 그림을 보냈어요',
      body: '눌러서 그림 보기',
      deeplink: `alcong://drawings/${first.id}`,
      read: false,
      createdAt: '2026-12-10T03:00:00.000Z',
    });
    expect(items[0].deeplink).toBe(`alcong://drawings/${lock.id}`);
    expect(res.body.unreadCount).toBe(2);
    expect(res.body.nextCursor).toBeNull();

    // 보낸 사람 목록에는 없다
    const mine = await http()
      .get('/v1/notifications')
      .set(...auth(c.a))
      .expect(200);
    expect(mine.body.items.filter((n: Item) => n.type.startsWith('DRAWING'))).toEqual([]);
  });

  it('keeps the list even when the push toggle is off', async () => {
    const c = await createCouple(ctx);
    await http()
      .patch('/v1/me/notification-prefs')
      .set(...auth(c.b))
      .send({ drawing: false })
      .expect(200);
    await sendDrawing(ctx, c.a);
    expect(ctx.push.ofType('DRAWING_RECEIVED')).toHaveLength(0);

    const res = await http()
      .get('/v1/notifications')
      .set(...auth(c.b))
      .expect(200);
    expect(res.body.items.map((n: Item) => n.type)).toContain('DRAWING_RECEIVED');
  });

  it('lists chat alerts but not "drawing now" alerts', async () => {
    const c = await createCouple(ctx);
    await http()
      .post('/v1/chat/messages')
      .set(...auth(c.a))
      .send({ clientMessageId: randomUUID(), type: 'TEXT', text: '안녕' })
      .expect(201);
    const s = await socketClient(ctx, c.a.accessToken);
    await s.emit('presence:topic_canvas', { inCanvas: true });
    s.close();
    expect(ctx.push.ofType('CHAT_MESSAGE')).toHaveLength(1);
    expect(ctx.push.ofType('PARTNER_DRAWING')).toHaveLength(1);

    const res = await http()
      .get('/v1/notifications')
      .set(...auth(c.b))
      .expect(200);
    const types = res.body.items.map((n: Item) => n.type);
    expect(types).toContain('CHAT_MESSAGE');
    expect(types).not.toContain('PARTNER_DRAWING');
    const chat = res.body.items.find((n: Item) => n.type === 'CHAT_MESSAGE');
    expect(chat).toMatchObject({ body: '안녕', deeplink: 'alcong://chat', read: false });
  });

  it('marks chat alerts read when the chat is read', async () => {
    const c = await createCouple(ctx);
    const sent = await http()
      .post('/v1/chat/messages')
      .set(...auth(c.a))
      .send({ clientMessageId: randomUUID(), type: 'TEXT', text: '오늘 뭐해?' })
      .expect(201);
    await http()
      .post('/v1/chat/read')
      .set(...auth(c.b))
      .send({ lastReadMessageId: sent.body.id })
      .expect(200);
    const res = await http()
      .get('/v1/notifications')
      .set(...auth(c.b))
      .expect(200);
    const chat = res.body.items.find((n: Item) => n.type === 'CHAT_MESSAGE');
    expect(chat.read).toBe(true);
  });

  it('pages with a cursor', async () => {
    const c = await createCouple(ctx);
    for (let i = 0; i < 3; i++) {
      await sendDrawing(ctx, c.a);
      ctx.clock.advanceMinutes(1);
    }
    const page1 = await http()
      .get('/v1/notifications?limit=2')
      .set(...auth(c.b))
      .expect(200);
    expect(page1.body.items).toHaveLength(2);
    const page2 = await http()
      .get(`/v1/notifications?limit=2&cursor=${page1.body.nextCursor}`)
      .set(...auth(c.b))
      .expect(200);
    const all = [...page1.body.items, ...page2.body.items].filter(
      (n: Item) => n.type === 'DRAWING_RECEIVED',
    );
    expect(all).toHaveLength(3);
    expect(new Set(all.map((n: Item) => n.id)).size).toBe(3);
  });

  it('marks selected or all as read, ignoring other users ids', async () => {
    const c = await createCouple(ctx);
    for (let i = 0; i < 3; i++) await sendDrawing(ctx, c.a);
    await sendDrawing(ctx, c.b);
    const list = await http()
      .get('/v1/notifications')
      .set(...auth(c.b))
      .expect(200);
    const ids = (list.body.items as Item[])
      .filter((n) => n.type === 'DRAWING_RECEIVED')
      .map((n) => n.id);
    const aList = await http()
      .get('/v1/notifications')
      .set(...auth(c.a))
      .expect(200);
    const othersId = (aList.body.items as Item[]).find((n) => n.type === 'DRAWING_RECEIVED')!.id;
    const unreadBefore = list.body.unreadCount as number;

    const res = await http()
      .post('/v1/notifications/read')
      .set(...auth(c.b))
      .send({ ids: [ids[0], othersId] })
      .expect(200);
    expect(res.body).toEqual({ unreadCount: unreadBefore - 1 });

    // 다른 사람 알림은 그대로
    const aAfter = await http()
      .get('/v1/notifications')
      .set(...auth(c.a))
      .expect(200);
    expect((aAfter.body.items as Item[]).find((n) => n.id === othersId)!.read).toBe(false);

    const all = await http()
      .post('/v1/notifications/read')
      .set(...auth(c.b))
      .send({})
      .expect(200);
    expect(all.body).toEqual({ unreadCount: 0 });
    const after = await http()
      .get('/v1/notifications')
      .set(...auth(c.b))
      .expect(200);
    expect((after.body.items as Item[]).every((n) => n.read)).toBe(true);

    await http()
      .post('/v1/notifications/read')
      .set(...auth(c.b))
      .send({ ids: ['not-a-uuid'] })
      .expect(400);
  });

  it('works without a couple (e.g. after disconnect)', async () => {
    const c = await createCouple(ctx);
    await http()
      .delete('/v1/couple')
      .set(...auth(c.a))
      .expect(204);
    const res = await http()
      .get('/v1/notifications')
      .set(...auth(c.b))
      .expect(200);
    expect(res.body.items.map((n: Item) => n.type)).toContain('COUPLE_DISCONNECTED');
  });
});
