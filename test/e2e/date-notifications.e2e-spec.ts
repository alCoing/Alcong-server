import request from 'supertest';
import { auth, createCouple, TestCouple } from '../utils/factories';
import { settle } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

/** 데이트·수첩 알림: 문구(애칭), data, 딥링크, 설정 토글 (명세 §4.16) */
describe('Date notifications (e2e)', () => {
  let ctx: TestContext;
  let c: TestCouple;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
    ctx.clock.set('2026-12-10T03:00:00.000Z');
    c = await createCouple(ctx);
    // 지연(b)이 민우(a)를 '자기'로 부른다
    await http()
      .patch('/v1/couple/me')
      .set(...auth(c.b))
      .send({ nicknameForPartner: '자기' })
      .expect(200);
    ctx.push.clear();
  });

  afterAll(async () => {
    await ctx.close();
  });

  const startDate = async (): Promise<string> =>
    (
      await http()
        .post('/v1/dates')
        .set(...auth(c.a))
        .expect(201)
    ).body.id;

  async function waitPush(type: string): Promise<void> {
    for (let i = 0; i < 100 && ctx.push.ofType(type).length === 0; i++) {
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  it('DATE_STARTED uses the nickname chosen by the receiver', async () => {
    const id = await startDate();
    await settle();
    expect(ctx.push.to(c.b.pushToken)).toEqual([
      {
        title: '자기가 데이트 기록을 시작했어요',
        body: '눌러서 함께 기록하기',
        data: { type: 'DATE_STARTED', deeplink: 'alcong://dates/active', dateId: id },
      },
    ]);
    expect(ctx.push.to(c.a.pushToken)).toEqual([]);

    const list = await http()
      .get('/v1/notifications')
      .set(...auth(c.b))
      .expect(200);
    expect(list.body.items[0]).toMatchObject({
      type: 'DATE_STARTED',
      title: '자기가 데이트 기록을 시작했어요',
      deeplink: 'alcong://dates/active',
    });
  });

  it('DATE_SUMMARY_READY links to the date for both', async () => {
    const id = await startDate();
    await http()
      .post(`/v1/dates/${id}/end`)
      .set(...auth(c.a))
      .expect(200);
    await waitPush('DATE_SUMMARY_READY');
    await settle();
    const pushes = ctx.push.ofType('DATE_SUMMARY_READY');
    expect(pushes.map((p) => p.token).sort()).toEqual([c.a.pushToken, c.b.pushToken].sort());
    expect(pushes[0].message).toEqual({
      title: '오늘 데이트 기록이 정리됐어요',
      body: '지도에서 우리가 다녀간 곳을 확인해보세요',
      data: { type: 'DATE_SUMMARY_READY', deeplink: `alcong://dates/${id}`, dateId: id },
    });
  });

  it('JOURNAL_UPDATED links to the journal page with the nickname', async () => {
    const id = await startDate();
    await http()
      .post(`/v1/dates/${id}/end`)
      .set(...auth(c.a))
      .expect(200);
    ctx.push.clear();
    await http()
      .put(`/v1/journal/${id}/note`)
      .set(...auth(c.a))
      .send({ text: '오늘 고마워' })
      .expect(200);
    await settle();
    expect(ctx.push.ofType('JOURNAL_UPDATED')).toEqual([
      {
        token: c.b.pushToken,
        message: {
          title: '자기가 수첩에 한마디 남겼어요',
          body: '우리들의 만남에서 확인해보세요',
          data: { type: 'JOURNAL_UPDATED', deeplink: `alcong://journal/${id}`, dateId: id },
        },
      },
    ]);
  });

  it('respects the date and journal toggles for push but keeps the in-app list', async () => {
    await http()
      .patch('/v1/me/notification-prefs')
      .set(...auth(c.b))
      .send({ date: false, journal: false })
      .expect(200);
    const id = await startDate();
    await http()
      .post(`/v1/dates/${id}/end`)
      .set(...auth(c.a))
      .expect(200);
    await http()
      .put(`/v1/journal/${id}/note`)
      .set(...auth(c.a))
      .send({ text: '오늘 고마워' })
      .expect(200);
    await waitPush('DATE_SUMMARY_READY');
    await settle();

    expect(ctx.push.to(c.b.pushToken)).toEqual([]);
    const list = await http()
      .get('/v1/notifications')
      .set(...auth(c.b))
      .expect(200);
    expect(list.body.items.map((n: { type: string }) => n.type).sort()).toEqual([
      'DATE_STARTED',
      'DATE_SUMMARY_READY',
      'JOURNAL_UPDATED',
    ]);
  });
});
