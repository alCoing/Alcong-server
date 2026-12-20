import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { auth, createCouple, createUser, renewTokens, uploadKey } from '../utils/factories';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Home (e2e)', () => {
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

  it('GET /home aggregates names, D+N, anniversary and photo', async () => {
    const { a, b } = await createCouple(ctx, { startedAt: '2026-09-05' });
    await http()
      .patch('/v1/couple/me')
      .set(...auth(a))
      .send({ nicknameForPartner: '자기' })
      .expect(200);
    const photoKey = await uploadKey(ctx, a, 'COUPLE_PHOTO');
    await http()
      .patch('/v1/couple')
      .set(...auth(a))
      .send({ photoKey })
      .expect(200);

    const res = await http()
      .get('/v1/home')
      .set(...auth(a))
      .expect(200);
    expect(res.body).toMatchObject({
      date: '2026-12-10',
      me: { id: a.userId, name: '민우' },
      partner: { id: b.userId, displayName: '자기' },
      dayCount: 97,
      nextAnniversary: { kind: 'DAYS', value: 100, daysLeft: 3 },
      couplePhotoUrl: expect.stringContaining(photoKey),
    });
  });

  it('shows the active date, this month count and recent ended dates', async () => {
    const c = await createCouple(ctx);
    let home = await http()
      .get('/v1/home')
      .set(...auth(c.a))
      .expect(200);
    expect(home.body).toMatchObject({ activeDate: null, monthDateCount: 0, recentDates: [] });

    // 11월 데이트 1개 + 12월 데이트 4개 (마지막은 진행 중)
    const ids: string[] = [];
    for (const iso of [
      '2026-11-20T03:00:00.000Z',
      '2026-12-01T03:00:00.000Z',
      '2026-12-03T03:00:00.000Z',
      '2026-12-05T03:00:00.000Z',
      '2026-12-10T03:00:00.000Z',
    ]) {
      ctx.clock.set(iso);
      renewTokens(ctx, c.a, c.b);
      const id = (
        await http()
          .post('/v1/dates')
          .set(...auth(c.a))
          .expect(201)
      ).body.id as string;
      ids.push(id);
      if (iso !== '2026-12-10T03:00:00.000Z') {
        await http()
          .post(`/v1/dates/${id}/end`)
          .set(...auth(c.a))
          .expect(200);
      }
    }

    home = await http()
      .get('/v1/home')
      .set(...auth(c.b))
      .expect(200);
    expect(home.body.activeDate).toMatchObject({ id: ids[4], status: 'ACTIVE' });
    expect(home.body.monthDateCount).toBe(4);
    expect(home.body.recentDates.map((d: { id: string }) => d.id)).toEqual([
      ids[3],
      ids[2],
      ids[1],
    ]);
    expect(home.body.recentDates[0]).toMatchObject({
      localDate: '2026-12-05',
      status: 'ENDED',
      photoCount: 0,
      coverThumbUrl: null,
      placeNames: [],
    });
  });

  it('returns no chat when nothing was sent', async () => {
    const { a } = await createCouple(ctx);
    const res = await http()
      .get('/v1/home')
      .set(...auth(a))
      .expect(200);
    expect(res.body.latestChat).toBeNull();
  });

  it('shows the latest chat message and my unread count ("자기와 채팅")', async () => {
    const { a, b } = await createCouple(ctx);
    const send = async (from: typeof a, body: object) => {
      const res = await http()
        .post('/v1/chat/messages')
        .set(...auth(from))
        .send({ clientMessageId: randomUUID(), ...body })
        .expect(201);
      ctx.clock.advanceMinutes(1);
      return res.body as { id: string };
    };
    await send(a, { type: 'TEXT', text: '뭐해?' });
    const first = await send(b, { type: 'TEXT', text: '김치찌개!' });
    await send(b, { type: 'TEXT', text: '오늘 주제 재밌다 ㅋㅋ' });
    const last = await send(b, { type: 'STICKER', sticker: 'HUG' });

    const home = () =>
      http()
        .get('/v1/home')
        .set(...auth(a))
        .expect(200);
    let res = await home();
    expect(res.body.latestChat).toEqual({
      messageId: last.id,
      senderId: b.userId,
      type: 'STICKER',
      preview: '꼬옥',
      createdAt: expect.any(String),
      unreadCount: 3,
    });

    await http()
      .post('/v1/chat/read')
      .set(...auth(a))
      .send({ lastReadMessageId: first.id })
      .expect(200);
    res = await home();
    expect(res.body.latestChat.unreadCount).toBe(2);

    // 상대 화면: 내가 보낸 메시지는 안 읽음 수에 포함되지 않음
    res = await http()
      .get('/v1/home')
      .set(...auth(b))
      .expect(200);
    expect(res.body.latestChat).toMatchObject({ messageId: last.id, unreadCount: 1 });
  });

  it('requires a couple', async () => {
    const user = await createUser(ctx);
    await http()
      .get('/v1/home')
      .set(...auth(user))
      .expect(404);
  });
});
