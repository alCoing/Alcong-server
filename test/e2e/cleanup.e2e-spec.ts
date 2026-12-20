import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CleanupService } from '../../src/modules/jobs/cleanup.service';
import { auth, createCouple, createUser, renewTokens, uploadKey } from '../utils/factories';
import { settle, socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Cleanup jobs (e2e)', () => {
  let ctx: TestContext;
  let cleanup: CleanupService;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
    cleanup = ctx.app.get(CleanupService);
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
    ctx.clock.set('2026-12-10T03:00:00.000Z');
    ctx.push.clear();
    ctx.storage.deleted.length = 0;
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('disconnected couples', () => {
    it('purges couple data and files after the retention period, keeps others', async () => {
      const gone = await createCouple(ctx);
      const kept = await createCouple(ctx);
      const drawingKey = await uploadKey(ctx, gone.a, 'DRAWING');
      await http()
        .post('/v1/chat/messages')
        .set(...auth(gone.a))
        .send({ clientMessageId: randomUUID(), type: 'DRAWING', photoKey: drawingKey })
        .expect(201);
      const photoKey = await uploadKey(ctx, gone.a, 'PHOTO');
      await http()
        .post('/v1/chat/messages')
        .set(...auth(gone.a))
        .send({ clientMessageId: randomUUID(), type: 'PHOTO', photoKey })
        .expect(201);
      const keptMessage = await http()
        .post('/v1/chat/messages')
        .set(...auth(kept.a))
        .send({ clientMessageId: randomUUID(), type: 'TEXT', text: '남아요' })
        .expect(201);
      await http()
        .delete('/v1/couple')
        .set(...auth(gone.a))
        .expect(204);

      // 보관 기간(30일) 안에는 그대로
      ctx.clock.advanceDays(29);
      await cleanup.purgeDisconnectedCouples();
      expect(await ctx.prisma.couple.count({ where: { id: gone.coupleId } })).toBe(1);
      expect(ctx.storage.deleted).toEqual([]);

      ctx.clock.advanceDays(2);
      await cleanup.purgeDisconnectedCouples();
      expect(await ctx.prisma.couple.count({ where: { id: gone.coupleId } })).toBe(0);
      expect(await ctx.prisma.message.count({ where: { coupleId: gone.coupleId } })).toBe(0);
      expect(await ctx.prisma.upload.count({ where: { coupleId: gone.coupleId } })).toBe(0);
      expect(ctx.storage.deleted).toEqual(expect.arrayContaining([drawingKey, photoKey]));
      expect(ctx.storage.deleted.every((k) => k.startsWith(`couples/${gone.coupleId}/`))).toBe(
        true,
      );

      // 다른 커플과 사용자 계정은 그대로
      expect(await ctx.prisma.message.count({ where: { id: keptMessage.body.id } })).toBe(1);
      expect(await ctx.prisma.user.count({ where: { id: gone.a.userId } })).toBe(1);

      // 다시 실행해도 안전
      await cleanup.purgeDisconnectedCouples();
    });

    it('does not touch active couples even if old', async () => {
      const c = await createCouple(ctx);
      ctx.clock.advanceDays(400);
      await cleanup.purgeDisconnectedCouples();
      expect(await ctx.prisma.couple.count({ where: { id: c.coupleId } })).toBe(1);
    });
  });

  it('deletes expired invite codes only', async () => {
    const a = await createUser(ctx);
    const b = await createUser(ctx);
    await http()
      .post('/v1/couple/invite-codes')
      .set(...auth(a))
      .expect(201);
    ctx.clock.advanceHours(23);
    renewTokens(ctx, b);
    await http()
      .post('/v1/couple/invite-codes')
      .set(...auth(b))
      .expect(201);
    ctx.clock.advanceHours(2); // a 의 코드만 만료(24시간)

    await cleanup.deleteExpiredInviteCodes();
    const left = await ctx.prisma.inviteCode.findMany();
    expect(left.map((c) => c.creatorId)).toEqual([b.userId]);
  });

  it('deletes unattached uploads after the grace period', async () => {
    const c = await createCouple(ctx);
    const orphan = await uploadKey(ctx, c.a, 'DRAWING');
    const used = await uploadKey(ctx, c.a, 'PHOTO');
    await http()
      .post('/v1/chat/messages')
      .set(...auth(c.a))
      .send({ clientMessageId: randomUUID(), type: 'PHOTO', photoKey: used })
      .expect(201);

    ctx.clock.advanceHours(23);
    renewTokens(ctx, c.a);
    const fresh = await uploadKey(ctx, c.a, 'PHOTO');
    ctx.clock.advanceHours(2);

    await cleanup.deleteOrphanUploads();
    expect(ctx.storage.deleted).toEqual([orphan]);
    const keys = (await ctx.prisma.upload.findMany()).map((u) => u.key);
    expect(keys).toEqual(expect.arrayContaining([used, fresh]));
    expect(keys).not.toContain(orphan);
  });

  it('deletes old in-app notifications', async () => {
    const c = await createCouple(ctx);
    const chat = () =>
      http()
        .post('/v1/chat/messages')
        .set(...auth(c.a))
        .send({ clientMessageId: randomUUID(), type: 'TEXT', text: '안녕' })
        .expect(201);
    await chat();
    ctx.clock.advanceDays(89);
    renewTokens(ctx, c.a);
    await chat();
    ctx.clock.advanceDays(2);

    await cleanup.deleteOldNotifications();
    const left = await ctx.prisma.notification.findMany({ where: { userId: c.b.userId } });
    expect(left).toHaveLength(1);
  });

  it('prunes presence left by sockets that no longer exist', async () => {
    const c = await createCouple(ctx);
    const a = await socketClient(ctx, c.a.accessToken);
    await a.first('presence:update');
    // 다른 인스턴스가 죽으면서 남긴 소켓 ID
    await ctx.redis.sadd(`presence:${c.b.userId}:online`, 'dead-socket');
    const b = await socketClient(ctx, c.b.accessToken);
    await settle();
    b.close();
    await settle();
    expect(await ctx.redis.scard(`presence:${c.b.userId}:online`)).toBe(1);

    const offline = a.next('presence:update');
    await cleanup.prunePresence();
    expect(await offline).toEqual({ userId: c.b.userId, online: false });
    expect(await ctx.redis.exists(`presence:${c.b.userId}:online`)).toBe(0);
    // 살아 있는 소켓은 그대로
    expect(await ctx.redis.scard(`presence:${c.a.userId}:online`)).toBe(1);
    a.close();
  });
});
