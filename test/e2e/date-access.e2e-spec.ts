import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { auth, createCouple, createUser, TestUser } from '../utils/factories';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

/** 데이트·수첩 모든 엔드포인트: 다른 커플은 404, 커플 없는 사용자도 404 (명세 §4.18) */
describe('Date access control (e2e)', () => {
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

  it('hides every date and journal resource from other couples', async () => {
    const c = await createCouple(ctx);
    const other = await createCouple(ctx);
    const dateId: string = (
      await http()
        .post('/v1/dates')
        .set(...auth(c.a))
        .expect(201)
    ).body.id;
    await http()
      .post(`/v1/dates/${dateId}/end`)
      .set(...auth(c.a))
      .expect(200);
    const id = randomUUID();
    const point = {
      clientPointId: randomUUID(),
      lat: 37.5,
      lng: 127,
      accuracy: 5,
      recordedAt: '2026-12-10T03:00:00.000Z',
    };

    const calls: Array<[string, (u: TestUser) => request.Test]> = [
      [
        'GET date',
        (u) =>
          http()
            .get(`/v1/dates/${dateId}`)
            .set(...auth(u)),
      ],
      [
        'end',
        (u) =>
          http()
            .post(`/v1/dates/${dateId}/end`)
            .set(...auth(u)),
      ],
      [
        'delete',
        (u) =>
          http()
            .delete(`/v1/dates/${dateId}`)
            .set(...auth(u)),
      ],
      [
        'locations',
        (u) =>
          http()
            .post(`/v1/dates/${dateId}/locations`)
            .set(...auth(u))
            .send({ points: [point] }),
      ],
      [
        'stay',
        (u) =>
          http()
            .patch(`/v1/dates/${dateId}/stays/${id}`)
            .set(...auth(u))
            .send({ placeName: 'x' }),
      ],
      [
        'photo',
        (u) =>
          http()
            .post(`/v1/dates/${dateId}/photos`)
            .set(...auth(u))
            .send({ clientAssetId: 'a', key: 'k', takenAt: '2026-12-10T03:00:00.000Z' }),
      ],
      [
        'photo delete',
        (u) =>
          http()
            .delete(`/v1/dates/${dateId}/photos/${id}`)
            .set(...auth(u)),
      ],
      [
        'journal',
        (u) =>
          http()
            .get(`/v1/journal/${dateId}`)
            .set(...auth(u)),
      ],
      [
        'journal patch',
        (u) =>
          http()
            .patch(`/v1/journal/${dateId}`)
            .set(...auth(u))
            .send({ version: 1, title: 'x' }),
      ],
      [
        'note',
        (u) =>
          http()
            .put(`/v1/journal/${dateId}/note`)
            .set(...auth(u))
            .send({ text: 'x' }),
      ],
      [
        'note delete',
        (u) =>
          http()
            .delete(`/v1/journal/${dateId}/note`)
            .set(...auth(u)),
      ],
      [
        'attachment',
        (u) =>
          http()
            .post(`/v1/journal/${dateId}/attachments`)
            .set(...auth(u))
            .send({ kind: 'STICKER', sticker: 'star', x: 0.5, y: 0.5 }),
      ],
      [
        'attachment patch',
        (u) =>
          http()
            .patch(`/v1/journal/${dateId}/attachments/${id}`)
            .set(...auth(u))
            .send({ x: 0.1 }),
      ],
      [
        'attachment delete',
        (u) =>
          http()
            .delete(`/v1/journal/${dateId}/attachments/${id}`)
            .set(...auth(u)),
      ],
    ];

    const single = await createUser(ctx);
    for (const [name, call] of calls) {
      const res = await call(other.a);
      expect({ name, status: res.status, code: res.body.error?.code }).toEqual({
        name,
        status: 404,
        code: 'DATE_NOT_FOUND',
      });
      const alone = await call(single);
      expect({ name, status: alone.status, code: alone.body.error?.code }).toEqual({
        name,
        status: 404,
        code: 'COUPLE_NOT_FOUND',
      });
    }

    // 목록·월간 수첩에도 보이지 않는다
    const list = await http()
      .get('/v1/dates')
      .set(...auth(other.a))
      .expect(200);
    expect(list.body.items).toEqual([]);
    const month = await http()
      .get('/v1/journal?month=2026-12')
      .set(...auth(other.a))
      .expect(200);
    expect(month.body.pages).toEqual([]);
    const active = await http()
      .get('/v1/dates/active')
      .set(...auth(other.a))
      .expect(200);
    expect(active.body.date).toBeNull();

    // 원래 커플은 그대로
    expect(await ctx.prisma.dateSession.count({ where: { id: dateId } })).toBe(1);
  });
});
