import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { auth, createCouple, createUser, TestCouple, uploadKey } from '../utils/factories';
import { settle, socketClient, TestSocket } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

interface Stroke {
  id: string;
  authorId: string;
  color: string;
  width: number;
  points: number[][];
}

interface Snapshot {
  sessionId: string;
  strokes: Stroke[];
}

describe('Canvas (e2e)', () => {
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

  const stroke = (overrides: Partial<Omit<Stroke, 'authorId'>> = {}) => ({
    strokeId: overrides.id ?? randomUUID(),
    color: overrides.color ?? '#FF6B9D',
    width: overrides.width ?? 4,
    points: overrides.points ?? [
      [10, 10, 0],
      [20, 25, 16],
      [30, 40, 33],
    ],
  });

  /** 두 사람 모두 캔버스에 입장 */
  const joinBoth = async (c: TestCouple): Promise<{ a: TestSocket; b: TestSocket }> => {
    const a = await socketClient(ctx, c.a.accessToken);
    const b = await socketClient(ctx, c.b.accessToken);
    expect(await a.emit('canvas:join')).toMatchObject({ ok: true });
    expect(await b.emit('canvas:join')).toMatchObject({ ok: true });
    return { a, b };
  };

  describe('session', () => {
    it('gets or creates the single active session (also concurrently)', async () => {
      const c = await createCouple(ctx);
      const results = await Promise.all([
        http()
          .post('/v1/canvas/session')
          .set(...auth(c.a)),
        http()
          .post('/v1/canvas/session')
          .set(...auth(c.b)),
        http()
          .post('/v1/canvas/session')
          .set(...auth(c.a)),
      ]);
      expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
      expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
      expect(results[0].body).toEqual({
        id: expect.any(String),
        createdAt: expect.any(String),
        strokes: [],
      });
      expect(await ctx.prisma.canvasSession.count({ where: { active: true } })).toBe(1);
    });

    it('requires a couple', async () => {
      const single = await createUser(ctx);
      await http()
        .post('/v1/canvas/session')
        .set(...auth(single))
        .expect(404);
      const s = await socketClient(ctx, single.accessToken);
      expect(await s.emit('canvas:join')).toMatchObject({
        ok: false,
        error: { code: 'COUPLE_NOT_FOUND' },
      });
      s.close();
    });
  });

  describe('drawing together', () => {
    it('relays points to the partner without storing them', async () => {
      const c = await createCouple(ctx);
      const { a, b } = await joinBoth(c);
      const payload = { strokeId: randomUUID(), points: [[1, 2, 0]], color: '#000000', width: 3 };
      const relayed = b.next('canvas:points');
      expect(await a.emit('canvas:points', payload)).toEqual({ ok: true });
      expect(await relayed).toEqual({ ...payload, userId: c.a.userId });
      expect(await ctx.prisma.canvasStroke.count()).toBe(0);
      a.close();
      b.close();
    });

    it('stores stroke_end idempotently and sends it to the partner', async () => {
      const c = await createCouple(ctx);
      const { a, b } = await joinBoth(c);
      const s = stroke();
      const relayed = b.next<Stroke>('canvas:stroke_end');
      expect(await a.emit('canvas:stroke_end', s)).toEqual({ ok: true });
      expect(await relayed).toEqual({
        id: s.strokeId,
        authorId: c.a.userId,
        color: s.color,
        width: s.width,
        points: s.points,
      });

      // 같은 스트로크 재전송은 한 번만 저장·중계
      expect(await a.emit('canvas:stroke_end', s)).toEqual({ ok: true });
      await settle();
      expect(b.received('canvas:stroke_end')).toHaveLength(1);
      expect(await ctx.prisma.canvasStroke.count()).toBe(1);
      a.close();
      b.close();
    });

    it('sends the stored strokes as a snapshot to a late joiner', async () => {
      const c = await createCouple(ctx);
      const a = await socketClient(ctx, c.a.accessToken);
      await a.emit('canvas:join');
      const s1 = stroke();
      const s2 = stroke({ color: '#00FF00' });
      const undone = stroke();
      await a.emit('canvas:stroke_end', s1);
      await a.emit('canvas:stroke_end', undone);
      await a.emit('canvas:stroke_end', s2);
      await a.emit('canvas:undo', { strokeId: undone.strokeId });
      // 저장 안 되는 중계는 스냅샷에 없음
      await a.emit('canvas:points', {
        strokeId: randomUUID(),
        points: [[0, 0, 0]],
        color: '#000000',
        width: 1,
      });

      const b = await socketClient(ctx, c.b.accessToken);
      const ack = await b.emit<{ ok: boolean; sessionId: string }>('canvas:join');
      const snapshot = await b.first<Snapshot>('canvas:snapshot');
      expect(snapshot.sessionId).toBe(ack.sessionId);
      expect(snapshot.strokes.map((st) => st.id)).toEqual([s1.strokeId, s2.strokeId]);
      expect(snapshot.strokes[1]).toEqual({
        id: s2.strokeId,
        authorId: c.a.userId,
        color: '#00FF00',
        width: s2.width,
        points: s2.points,
      });

      const rest = await http()
        .post('/v1/canvas/session')
        .set(...auth(c.b))
        .expect(200);
      expect(rest.body.strokes).toEqual(snapshot.strokes);
      a.close();
      b.close();
    });

    it('undoes only my own strokes', async () => {
      const c = await createCouple(ctx);
      const { a, b } = await joinBoth(c);
      const mine = stroke();
      const theirs = stroke();
      await a.emit('canvas:stroke_end', mine);
      await b.emit('canvas:stroke_end', theirs);

      const denied = await a.emit('canvas:undo', { strokeId: theirs.strokeId });
      expect(denied).toMatchObject({ ok: false, error: { code: 'STROKE_NOT_FOUND' } });

      const seen = b.next('canvas:undo');
      expect(await a.emit('canvas:undo', { strokeId: mine.strokeId })).toEqual({ ok: true });
      expect(await seen).toEqual({ strokeId: mine.strokeId, userId: c.a.userId });

      const stored = await ctx.prisma.canvasStroke.findMany({ orderBy: { seq: 'asc' } });
      expect(stored.map((st) => [st.id, st.undone])).toEqual([
        [mine.strokeId, true],
        [theirs.strokeId, false],
      ]);
      a.close();
      b.close();
    });

    it('clears all strokes for both', async () => {
      const c = await createCouple(ctx);
      const { a, b } = await joinBoth(c);
      await a.emit('canvas:stroke_end', stroke());
      await b.emit('canvas:stroke_end', stroke());

      const seen = a.next('canvas:clear');
      expect(await b.emit('canvas:clear')).toEqual({ ok: true });
      expect(await seen).toEqual({ userId: c.b.userId });

      const late = await socketClient(ctx, c.a.accessToken);
      await late.emit('canvas:join');
      expect((await late.first<Snapshot>('canvas:snapshot')).strokes).toEqual([]);
      a.close();
      b.close();
      late.close();
    });

    it('relays cursor to the partner and rate limits it', async () => {
      const c = await createCouple(ctx);
      const { a, b } = await joinBoth(c);
      const seen = b.next('canvas:cursor');
      expect(await a.emit('canvas:cursor', { x: 0.5, y: 0.25 })).toEqual({ ok: true });
      expect(await seen).toEqual({ userId: c.a.userId, x: 0.5, y: 0.25 });

      // 같은 1초 안에 상한(설정값)을 넘으면 거부
      let limited = false;
      for (let i = 0; i < 40 && !limited; i++) {
        const res = await a.emit('canvas:cursor', { x: 0.1, y: 0.1 });
        limited = !res.ok && res.error?.code === 'TOO_MANY_REQUESTS';
      }
      expect(limited).toBe(true);

      // 다음 초에는 다시 허용
      ctx.clock.advance(1000);
      expect(await a.emit('canvas:cursor', { x: 0.1, y: 0.1 })).toEqual({ ok: true });
      a.close();
      b.close();
    });

    it('rejects invalid payloads and events before joining', async () => {
      const c = await createCouple(ctx);
      const a = await socketClient(ctx, c.a.accessToken);
      const notJoined = await a.emit('canvas:stroke_end', stroke());
      expect(notJoined).toMatchObject({ ok: false, error: { code: 'CANVAS_NOT_JOINED' } });
      expect(await a.emit('canvas:points', stroke())).toMatchObject({
        ok: false,
        error: { code: 'CANVAS_NOT_JOINED' },
      });

      await a.emit('canvas:join');
      for (const bad of [
        { ...stroke(), strokeId: 'not-a-uuid' },
        { ...stroke(), points: [[1, 2]] },
        { ...stroke(), points: [[1, 'x', 3]] },
        { ...stroke(), points: [] },
        { ...stroke(), width: -1 },
        { ...stroke(), color: 'x'.repeat(100) },
      ]) {
        expect(await a.emit('canvas:stroke_end', bad)).toMatchObject({
          ok: false,
          error: { code: 'VALIDATION_FAILED' },
        });
      }
      expect(await a.emit('canvas:cursor', { x: 'left' })).toMatchObject({
        ok: false,
        error: { code: 'VALIDATION_FAILED' },
      });
      expect(await ctx.prisma.canvasStroke.count()).toBe(0);

      // 캔버스에서 나가면 더 이상 그릴 수 없다
      expect(await a.emit('canvas:leave')).toEqual({ ok: true });
      expect(await a.emit('canvas:stroke_end', stroke())).toMatchObject({
        ok: false,
        error: { code: 'CANVAS_NOT_JOINED' },
      });
      a.close();
    });

    it('does not leak canvas events to other couples', async () => {
      const c1 = await createCouple(ctx);
      const c2 = await createCouple(ctx);
      const { a, b } = await joinBoth(c1);
      const stranger = await socketClient(ctx, c2.a.accessToken);
      await stranger.emit('canvas:join');
      expect((await stranger.first<Snapshot>('canvas:snapshot')).strokes).toEqual([]);

      await a.emit('canvas:stroke_end', stroke());
      await a.emit('canvas:points', stroke());
      await a.emit('canvas:cursor', { x: 1, y: 1 });
      await a.emit('canvas:clear');
      await settle();
      for (const event of ['canvas:stroke_end', 'canvas:points', 'canvas:cursor', 'canvas:clear']) {
        expect(stranger.received(event)).toHaveLength(0);
      }
      a.close();
      b.close();
      stranger.close();
    });

    it('shows the partner in the canvas through presence', async () => {
      const c = await createCouple(ctx);
      const a = await socketClient(ctx, c.a.accessToken);
      const b = await socketClient(ctx, c.b.accessToken);
      await a.first('presence:update');
      await settle();

      const joined = a.next('presence:update');
      await b.emit('canvas:join');
      expect(await joined).toEqual({
        userId: c.b.userId,
        online: true,
        inCanvas: true,
        inTopicCanvas: false,
      });

      const left = a.next('presence:update');
      await b.emit('canvas:leave');
      expect(await left).toMatchObject({ userId: c.b.userId, inCanvas: false });
      a.close();
      b.close();
    });
  });

  describe('sending the result', () => {
    const send = async (c: TestCouple, who: 'a' | 'b' = 'a') => {
      const user = c[who];
      const imageKey = await uploadKey(ctx, user, 'DRAWING');
      const strokesKey = await uploadKey(ctx, user, 'STROKES');
      return http()
        .post('/v1/canvas/session/send')
        .set(...auth(user))
        .send({ imageKey, strokesKey, width: 1080, height: 1080 });
    };

    it('creates a FREE drawing, grants XP, ends the session', async () => {
      const c = await createCouple(ctx);
      const { a, b } = await joinBoth(c);
      await a.emit('canvas:stroke_end', stroke());
      const session = await ctx.prisma.canvasSession.findFirstOrThrow({ where: { active: true } });
      const received = b.next<{ id: string; kind: string }>('drawing:received');
      const ended = b.next<{ sessionId: string; drawingId: string }>('canvas:ended');
      const xp = b.next<{ kind: string; amount: number }>('xp:gained');

      const res = await send(c);
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ kind: 'FREE', authorId: c.a.userId });
      expect(await received).toMatchObject({ id: res.body.id, kind: 'FREE' });
      expect(await ended).toEqual({ sessionId: session.id, drawingId: res.body.id });
      expect(await xp).toMatchObject({ kind: 'DRAWING_SENT', amount: 10 });

      const home = await http()
        .get('/v1/home')
        .set(...auth(c.b))
        .expect(200);
      expect(home.body.partnerLatestDrawing.id).toBe(res.body.id);

      // 세션이 끝났으므로 다음 입장은 새 세션
      expect(await a.emit('canvas:stroke_end', stroke())).toMatchObject({
        ok: false,
        error: { code: 'CANVAS_NOT_JOINED' },
      });
      const next = await http()
        .post('/v1/canvas/session')
        .set(...auth(c.a))
        .expect(200);
      expect(next.body.id).not.toBe(session.id);
      expect(next.body.strokes).toEqual([]);
      a.close();
      b.close();
    });

    it('sends only once when both press send at the same time', async () => {
      const c = await createCouple(ctx);
      await http()
        .post('/v1/canvas/session')
        .set(...auth(c.a))
        .expect(200);
      const results = await Promise.all([send(c, 'a'), send(c, 'b')]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 404]);
      expect(await ctx.prisma.drawing.count()).toBe(1);
    });

    it('returns 404 without an active session and rejects foreign keys', async () => {
      const c = await createCouple(ctx);
      const res = await send(c);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('CANVAS_SESSION_NOT_FOUND');

      await http()
        .post('/v1/canvas/session')
        .set(...auth(c.a))
        .expect(200);
      const partnerKey = await uploadKey(ctx, c.b, 'DRAWING');
      const bad = await http()
        .post('/v1/canvas/session/send')
        .set(...auth(c.a))
        .send({ imageKey: partnerKey, width: 1080, height: 1080 })
        .expect(400);
      expect(bad.body.error.code).toBe('INVALID_UPLOAD_KEY');
      // 실패하면 세션은 그대로
      expect(await ctx.prisma.canvasSession.count({ where: { active: true } })).toBe(1);
    });
  });
});
