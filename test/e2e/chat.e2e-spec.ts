import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { auth, createCouple, createUser, sendDrawing, uploadKey } from '../utils/factories';
import { settle, socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

interface Message {
  id: string;
  clientMessageId: string;
  senderId: string;
  type: string;
  text: string | null;
  photoUrl: string | null;
  drawing: { id: string } | null;
  sticker: string | null;
  createdAt: string;
}

interface Ack {
  ok: boolean;
  message?: Message;
  error?: { code: string };
}

describe('Chat (e2e)', () => {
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

  const text = (body: string, clientMessageId = randomUUID()) => ({
    clientMessageId,
    type: 'TEXT',
    text: body,
  });

  describe('sending', () => {
    it('sends via socket and delivers chat:message to both members', async () => {
      const c = await createCouple(ctx);
      const sender = await socketClient(ctx, c.a.accessToken);
      const myOther = await socketClient(ctx, c.a.accessToken);
      const partner = await socketClient(ctx, c.b.accessToken);
      const partnerGot = partner.next<Message>('chat:message');
      const otherGot = myOther.next<Message>('chat:message');

      const ack = await sender.emit<Ack>('chat:send', text('오늘 뭐해?'));
      expect(ack.ok).toBe(true);
      expect(ack.message).toMatchObject({
        senderId: c.a.userId,
        type: 'TEXT',
        text: '오늘 뭐해?',
        photoUrl: null,
        drawing: null,
        sticker: null,
      });
      expect(await partnerGot).toEqual(ack.message);
      expect(await otherGot).toEqual(ack.message);
      expect(await ctx.prisma.message.count()).toBe(1);
      sender.close();
      myOther.close();
      partner.close();
    });

    it('stores only one message for a repeated clientMessageId (socket + REST)', async () => {
      const c = await createCouple(ctx);
      const sender = await socketClient(ctx, c.a.accessToken);
      const partner = await socketClient(ctx, c.b.accessToken);
      const payload = text('안녕');

      const first = await sender.emit<Ack>('chat:send', payload);
      const again = await sender.emit<Ack>('chat:send', payload);
      const rest = await http()
        .post('/v1/chat/messages')
        .set(...auth(c.a))
        .send({ ...payload, text: '다른 내용' })
        .expect(201);

      expect(again.message!.id).toBe(first.message!.id);
      expect(rest.body.id).toBe(first.message!.id);
      expect(rest.body.text).toBe('안녕');
      expect(await ctx.prisma.message.count()).toBe(1);
      await settle();
      expect(partner.received('chat:message')).toHaveLength(1);
      sender.close();
      partner.close();
    });

    it('stores one message when the same clientMessageId is sent concurrently', async () => {
      const c = await createCouple(ctx);
      const payload = text('동시에');
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          http()
            .post('/v1/chat/messages')
            .set(...auth(c.a))
            .send(payload),
        ),
      );
      expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
      expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
      expect(await ctx.prisma.message.count()).toBe(1);
    });

    it('allows the same clientMessageId from different senders', async () => {
      const c = await createCouple(ctx);
      const id = randomUUID();
      await http()
        .post('/v1/chat/messages')
        .set(...auth(c.a))
        .send(text('a', id))
        .expect(201);
      await http()
        .post('/v1/chat/messages')
        .set(...auth(c.b))
        .send(text('b', id))
        .expect(201);
      expect(await ctx.prisma.message.count()).toBe(2);
    });

    it('sends photo, drawing and sticker messages', async () => {
      const c = await createCouple(ctx);
      const photoKey = await uploadKey(ctx, c.a, 'PHOTO');
      const photo = await http()
        .post('/v1/chat/messages')
        .set(...auth(c.a))
        .send({ clientMessageId: randomUUID(), type: 'PHOTO', photoKey })
        .expect(201);
      expect(photo.body.photoUrl).toEqual(expect.any(String));

      // 상대가 보낸 그림도 채팅으로 공유할 수 있다
      const drawing = await sendDrawing(ctx, c.b);
      const shared = await http()
        .post('/v1/chat/messages')
        .set(...auth(c.a))
        .send({ clientMessageId: randomUUID(), type: 'DRAWING', drawingId: drawing.id })
        .expect(201);
      expect(shared.body.drawing).toMatchObject({ id: drawing.id, imageUrl: expect.any(String) });

      const sticker = await http()
        .post('/v1/chat/messages')
        .set(...auth(c.a))
        .send({ clientMessageId: randomUUID(), type: 'STICKER', sticker: 'MISS_YOU' })
        .expect(201);
      expect(sticker.body.sticker).toBe('MISS_YOU');
    });

    it('rejects invalid messages', async () => {
      const c = await createCouple(ctx);
      const send = (body: object) =>
        http()
          .post('/v1/chat/messages')
          .set(...auth(c.a))
          .send({ clientMessageId: randomUUID(), ...body });

      for (const body of [
        { type: 'TEXT' },
        { type: 'TEXT', text: '' },
        { type: 'TEXT', text: 'x'.repeat(1001) },
        { type: 'STICKER', sticker: 'DANCE' },
        { type: 'STICKER' },
        { type: 'PHOTO' },
        { type: 'DRAWING' },
        { type: 'VIDEO' },
      ]) {
        const res = await send(body).expect(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
      }
      const noId = await http()
        .post('/v1/chat/messages')
        .set(...auth(c.a))
        .send({ type: 'TEXT', text: 'hi' })
        .expect(400);
      expect(noId.body.error.code).toBe('VALIDATION_FAILED');

      // 상대가 발급받은 사진 키
      const partnerKey = await uploadKey(ctx, c.b, 'PHOTO');
      const stolen = await send({ type: 'PHOTO', photoKey: partnerKey }).expect(400);
      expect(stolen.body.error.code).toBe('INVALID_UPLOAD_KEY');

      // 다른 커플의 그림
      const other = await createCouple(ctx);
      const foreign = await sendDrawing(ctx, other.a);
      const res = await send({ type: 'DRAWING', drawingId: foreign.id }).expect(404);
      expect(res.body.error.code).toBe('DRAWING_NOT_FOUND');
      expect(await ctx.prisma.message.count()).toBe(0);
    });

    it('cannot share an unrevealed topic drawing through chat', async () => {
      const c = await createCouple(ctx);
      const imageKey = await uploadKey(ctx, c.a, 'DRAWING');
      await http()
        .post('/v1/topics/today/entries')
        .set(...auth(c.a))
        .send({ drawing: { imageKey, width: 1080, height: 1080 } })
        .expect(201);
      const entry = await ctx.prisma.topicEntry.findFirstOrThrow({
        where: { userId: c.a.userId },
      });
      const partner = await socketClient(ctx, c.b.accessToken);
      const res = await http()
        .post('/v1/chat/messages')
        .set(...auth(c.a))
        .send({ clientMessageId: randomUUID(), type: 'DRAWING', drawingId: entry.drawingId })
        .expect(404);
      expect(res.body.error.code).toBe('DRAWING_NOT_FOUND');
      await settle();
      expect(JSON.stringify(partner.received('chat:message'))).not.toContain(imageKey);
      partner.close();
    });

    it('acks socket validation and couple errors', async () => {
      const c = await createCouple(ctx);
      const s = await socketClient(ctx, c.a.accessToken);
      const bad = await s.emit<Ack>('chat:send', { clientMessageId: randomUUID(), type: 'TEXT' });
      expect(bad).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } });
      s.close();

      const single = await createUser(ctx);
      const ss = await socketClient(ctx, single.accessToken);
      const res = await ss.emit<Ack>('chat:send', text('혼자'));
      expect(res).toMatchObject({ ok: false, error: { code: 'COUPLE_NOT_FOUND' } });
      ss.close();
      await http()
        .post('/v1/chat/messages')
        .set(...auth(single))
        .send(text('혼자'))
        .expect(404);
    });
  });

  describe('push and XP', () => {
    it('pushes CHAT_MESSAGE only when partner is offline and chat alerts are on', async () => {
      const c = await createCouple(ctx);
      await http()
        .post('/v1/chat/messages')
        .set(...auth(c.a))
        .send(text('보고싶어'))
        .expect(201);
      let pushes = ctx.push.ofType('CHAT_MESSAGE');
      expect(pushes).toHaveLength(1);
      expect(pushes[0].token).toBe(c.b.pushToken);
      expect(pushes[0].message.title).toBe('민우');
      expect(pushes[0].message.body).toBe('보고싶어');

      await http()
        .post('/v1/chat/messages')
        .set(...auth(c.a))
        .send({ clientMessageId: randomUUID(), type: 'STICKER', sticker: 'GOOD_NIGHT' })
        .expect(201);
      expect(ctx.push.ofType('CHAT_MESSAGE')[1].message.body).toBe('잘 자');

      // 상대가 앱에 있으면 푸시 없음
      const online = await socketClient(ctx, c.b.accessToken);
      await online.first('presence:update'); // 접속 처리(presence 등록)가 끝날 때까지
      ctx.push.clear();
      await http()
        .post('/v1/chat/messages')
        .set(...auth(c.a))
        .send(text('있어?'))
        .expect(201);
      expect(ctx.push.ofType('CHAT_MESSAGE')).toHaveLength(0);
      online.close();
      await settle();

      // 채팅 알림을 끄면 푸시 없음
      await http()
        .patch('/v1/me/notification-prefs')
        .set(...auth(c.b))
        .send({ chat: false })
        .expect(200);
      await http()
        .post('/v1/chat/messages')
        .set(...auth(c.a))
        .send(text('자?'))
        .expect(201);
      expect(ctx.push.ofType('CHAT_MESSAGE')).toHaveLength(0);
      pushes = ctx.push.ofType('CHAT_MESSAGE');
      expect(pushes).toHaveLength(0);
    });

    it('grants chat XP up to 5 times a day', async () => {
      const c = await createCouple(ctx);
      const s = await socketClient(ctx, c.b.accessToken);
      for (let i = 0; i < 6; i++) {
        await http()
          .post('/v1/chat/messages')
          .set(...auth(c.a))
          .send(text(`메시지 ${i}`))
          .expect(201);
      }
      await settle();
      const chatXp = (s.received('xp:gained') as { kind: string }[]).filter(
        (x) => x.kind === 'CHAT',
      );
      expect(chatXp).toHaveLength(5);
      const pet = await http()
        .get('/v1/pet')
        .set(...auth(c.a))
        .expect(200);
      expect(pet.body.today.chatXpCount).toBe(5);
      s.close();
    });
  });

  describe('history', () => {
    it('pages messages from newest to oldest', async () => {
      const c = await createCouple(ctx);
      const ids: string[] = [];
      for (let i = 0; i < 5; i++) {
        const res = await http()
          .post('/v1/chat/messages')
          .set(...auth(i % 2 === 0 ? c.a : c.b))
          .send(text(`m${i}`))
          .expect(201);
        ids.push(res.body.id);
      }

      const first = await http()
        .get('/v1/chat/messages?limit=2')
        .set(...auth(c.a))
        .expect(200);
      expect(first.body.items.map((m: Message) => m.text)).toEqual(['m4', 'm3']);
      const second = await http()
        .get(`/v1/chat/messages?limit=2&cursor=${first.body.nextCursor}`)
        .set(...auth(c.a))
        .expect(200);
      expect(second.body.items.map((m: Message) => m.text)).toEqual(['m2', 'm1']);
      const last = await http()
        .get(`/v1/chat/messages?limit=2&cursor=${second.body.nextCursor}`)
        .set(...auth(c.a))
        .expect(200);
      expect(last.body.items.map((m: Message) => m.id)).toEqual([ids[0]]);
      expect(last.body.nextCursor).toBeNull();
    });

    it('does not show messages to other couples', async () => {
      const c1 = await createCouple(ctx);
      const c2 = await createCouple(ctx);
      const stranger = await socketClient(ctx, c2.a.accessToken);
      const sent = await http()
        .post('/v1/chat/messages')
        .set(...auth(c1.a))
        .send(text('비밀'))
        .expect(201);
      await settle();
      expect(stranger.received('chat:message')).toHaveLength(0);
      stranger.close();

      const list = await http()
        .get('/v1/chat/messages')
        .set(...auth(c2.a))
        .expect(200);
      expect(list.body.items).toEqual([]);

      // 다른 커플 메시지를 커서나 읽음으로 써도 404
      await http()
        .get(`/v1/chat/messages?cursor=${sent.body.id}`)
        .set(...auth(c2.a))
        .expect(404);
      const read = await http()
        .post('/v1/chat/read')
        .set(...auth(c2.a))
        .send({ lastReadMessageId: sent.body.id })
        .expect(404);
      expect(read.body.error.code).toBe('MESSAGE_NOT_FOUND');
    });
  });

  describe('read receipts', () => {
    it('marks read via REST and socket, notifies partner, never moves backwards', async () => {
      const c = await createCouple(ctx);
      const ids: string[] = [];
      for (let i = 0; i < 3; i++) {
        const res = await http()
          .post('/v1/chat/messages')
          .set(...auth(c.a))
          .send(text(`m${i}`))
          .expect(201);
        ids.push(res.body.id);
      }
      const sender = await socketClient(ctx, c.a.accessToken);
      const reader = await socketClient(ctx, c.b.accessToken);

      let list = await http()
        .get('/v1/chat/messages')
        .set(...auth(c.a))
        .expect(200);
      expect(list.body.partnerLastReadMessageId).toBeNull();

      const seen = sender.next('chat:read');
      const res = await http()
        .post('/v1/chat/read')
        .set(...auth(c.b))
        .send({ lastReadMessageId: ids[1] })
        .expect(200);
      expect(res.body).toEqual({ lastReadMessageId: ids[1] });
      expect(await seen).toEqual({ userId: c.b.userId, lastReadMessageId: ids[1] });

      // 과거 메시지로는 되돌아가지 않는다
      const back = await reader.emit<{ ok: boolean; lastReadMessageId: string }>('chat:read', {
        lastReadMessageId: ids[0],
      });
      expect(back).toEqual({ ok: true, lastReadMessageId: ids[1] });

      const latest = sender.next('chat:read');
      const forward = await reader.emit('chat:read', { lastReadMessageId: ids[2] });
      expect(forward).toEqual({ ok: true, lastReadMessageId: ids[2] });
      expect(await latest).toEqual({ userId: c.b.userId, lastReadMessageId: ids[2] });

      list = await http()
        .get('/v1/chat/messages')
        .set(...auth(c.a))
        .expect(200);
      expect(list.body.partnerLastReadMessageId).toBe(ids[2]);
      expect(list.body.myLastReadMessageId).toBeNull();
      sender.close();
      reader.close();
    });

    it('relays typing to the partner only', async () => {
      const c = await createCouple(ctx);
      const a = await socketClient(ctx, c.a.accessToken);
      const aOther = await socketClient(ctx, c.a.accessToken);
      const b = await socketClient(ctx, c.b.accessToken);
      const typing = b.next('chat:typing');
      expect(await a.emit('chat:typing')).toEqual({ ok: true });
      expect(await typing).toEqual({ userId: c.a.userId });
      await settle();
      expect(aOther.received('chat:typing')).toHaveLength(0);
      a.close();
      aOther.close();
      b.close();
    });
  });
});
