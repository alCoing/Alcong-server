import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { JOURNAL_CONFIG, STICKERS } from '../../src/config/journal';
import {
  auth,
  createCouple,
  renewTokens,
  TestCouple,
  TestUser,
  uploadKey,
} from '../utils/factories';
import { settle, socketClient } from '../utils/socket-client';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

const MIN = 60_000;

describe('Journal (e2e)', () => {
  let ctx: TestContext;
  let jpeg: Buffer;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
    jpeg = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#fc6' } })
      .jpeg()
      .toBuffer();
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
    ctx.push.clear();
  });

  afterAll(async () => {
    await ctx.close();
  });

  async function waitUntil(check: () => Promise<boolean>): Promise<void> {
    for (let i = 0; i < 100; i++) {
      if (await check()) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('condition not met');
  }

  /** iso 에 시작해 사진 n장(10분 간격)을 올리고 2시간 뒤 종료. 썸네일까지 기다린다 */
  async function dateWithPhotos(c: TestCouple, iso: string, n: number) {
    ctx.clock.set(iso);
    renewTokens(ctx, c.a, c.b);
    const id: string = (
      await http()
        .post('/v1/dates')
        .set(...auth(c.a))
        .expect(201)
    ).body.id;
    ctx.clock.advanceMinutes(120);
    renewTokens(ctx, c.a, c.b);
    const photoIds: string[] = [];
    for (let i = 0; i < n; i++) {
      const key = await uploadKey(ctx, c.a, 'DATE_PHOTO');
      ctx.storage.put(key, jpeg);
      const res = await http()
        .post(`/v1/dates/${id}/photos`)
        .set(...auth(c.a))
        .send({
          clientAssetId: randomUUID(),
          key,
          takenAt: new Date(new Date(iso).getTime() + (i + 1) * 10 * MIN).toISOString(),
        })
        .expect(201);
      photoIds.push(res.body.id);
    }
    await http()
      .post(`/v1/dates/${id}/end`)
      .set(...auth(c.a))
      .expect(200);
    await waitUntil(
      async () =>
        (await ctx.prisma.datePhoto.count({ where: { sessionId: id, imageStatus: 'PENDING' } })) ===
          0 &&
        (await ctx.prisma.dateSession.findUniqueOrThrow({ where: { id } })).summaryStatus !==
          'PENDING',
    );
    return { id, photoIds };
  }

  const patchPage = (user: TestUser, id: string, body: Record<string, unknown>) =>
    http()
      .patch(`/v1/journal/${id}`)
      .set(...auth(user))
      .send(body);

  describe('page', () => {
    it('creates an empty draft when the date ends', async () => {
      const c = await createCouple(ctx);
      ctx.clock.set('2026-12-10T03:00:00.000Z');
      renewTokens(ctx, c.a, c.b);
      const id: string = (
        await http()
          .post('/v1/dates')
          .set(...auth(c.a))
          .expect(201)
      ).body.id;
      const active = await http()
        .get(`/v1/journal/${id}`)
        .set(...auth(c.a))
        .expect(404);
      expect(active.body.error.code).toBe('JOURNAL_NOT_FOUND');

      await http()
        .post(`/v1/dates/${id}/end`)
        .set(...auth(c.b))
        .expect(200);
      const res = await http()
        .get(`/v1/journal/${id}`)
        .set(...auth(c.a))
        .expect(200);
      expect(res.body).toEqual({
        dateId: id,
        localDate: '2026-12-10',
        title: null,
        version: 1,
        coverPhotoId: null,
        photos: [],
        stays: [],
        notes: [],
        attachments: [],
        updatedAt: expect.any(String),
      });
      expect(await ctx.prisma.journalEntry.count()).toBe(1);
    });

    it('updates title, cover and photo order with optimistic locking', async () => {
      const c = await createCouple(ctx);
      const { id, photoIds } = await dateWithPhotos(c, '2026-12-10T03:00:00.000Z', 3);
      let page = await http()
        .get(`/v1/journal/${id}`)
        .set(...auth(c.a))
        .expect(200);
      expect(page.body.photos.map((p: { id: string }) => p.id)).toEqual(photoIds);
      expect(page.body.coverPhotoId).toBe(photoIds[0]);

      const partner = await socketClient(ctx, c.b.accessToken);
      const event = partner.next('journal:updated');
      const [p1, p2, p3] = photoIds;
      page = await patchPage(c.a, id, {
        version: 1,
        title: '  성수에서 첫 겨울 데이트 ',
        coverPhotoId: p2,
        photoOrder: [p3, p1],
      }).expect(200);
      expect(page.body).toMatchObject({
        version: 2,
        title: '성수에서 첫 겨울 데이트',
        coverPhotoId: p2,
      });
      // 배치에 없는 사진은 뒤에
      expect(page.body.photos.map((p: { id: string }) => p.id)).toEqual([p3, p1, p2]);
      expect(await event).toEqual({ dateId: id, userId: c.a.userId, part: 'page' });
      partner.close();

      const stale = await patchPage(c.b, id, { version: 1, title: '덮어쓰기' }).expect(409);
      expect(stale.body.error).toMatchObject({
        code: 'JOURNAL_VERSION_CONFLICT',
        details: { currentVersion: 2 },
      });

      const cleared = await patchPage(c.b, id, { version: 2, title: '' }).expect(200);
      expect(cleared.body).toMatchObject({ version: 3, title: null, coverPhotoId: p2 });
    });

    it('lets only one of two concurrent edits with the same version win', async () => {
      const c = await createCouple(ctx);
      const { id } = await dateWithPhotos(c, '2026-12-10T03:00:00.000Z', 0);
      const results = await Promise.all([
        patchPage(c.a, id, { version: 1, title: 'A' }),
        patchPage(c.b, id, { version: 1, title: 'B' }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const entry = await ctx.prisma.journalEntry.findFirstOrThrow();
      expect(entry.version).toBe(2);
    });

    it('rejects photos of other dates and invalid fields', async () => {
      const c = await createCouple(ctx);
      const first = await dateWithPhotos(c, '2026-12-10T03:00:00.000Z', 1);
      const second = await dateWithPhotos(c, '2026-12-11T03:00:00.000Z', 1);
      const res = await patchPage(c.a, first.id, {
        version: 1,
        coverPhotoId: second.photoIds[0],
      }).expect(400);
      expect(res.body.error.code).toBe('JOURNAL_INVALID_PHOTO');
      await patchPage(c.a, first.id, {
        version: 1,
        photoOrder: [first.photoIds[0], second.photoIds[0]],
      }).expect(400);
      await patchPage(c.a, first.id, {
        version: 1,
        title: 'a'.repeat(JOURNAL_CONFIG.titleMaxLength + 1),
      }).expect(400);
      await patchPage(c.a, first.id, { title: '버전 없음' }).expect(400);
    });

    it('hides other couples', async () => {
      const c = await createCouple(ctx);
      const { id } = await dateWithPhotos(c, '2026-12-10T03:00:00.000Z', 0);
      const other = await createCouple(ctx);
      const res = await http()
        .get(`/v1/journal/${id}`)
        .set(...auth(other.a))
        .expect(404);
      expect(res.body.error.code).toBe('DATE_NOT_FOUND');
      await http()
        .put(`/v1/journal/${id}/note`)
        .set(...auth(other.a))
        .send({ text: '남의 수첩' })
        .expect(404);
    });
  });

  describe('notes', () => {
    it('stores one note per person and notifies the partner once in a while', async () => {
      const c = await createCouple(ctx);
      const { id } = await dateWithPhotos(c, '2026-12-10T03:00:00.000Z', 0);
      const partner = await socketClient(ctx, c.b.accessToken);
      const event = partner.next('journal:updated');

      const mine = await http()
        .put(`/v1/journal/${id}/note`)
        .set(...auth(c.a))
        .send({ text: ' 오늘 파스타 진짜 맛있었다 ' })
        .expect(200);
      expect(mine.body).toEqual({
        userId: c.a.userId,
        text: '오늘 파스타 진짜 맛있었다',
        updatedAt: expect.any(String),
      });
      expect(await event).toEqual({ dateId: id, userId: c.a.userId, part: 'note' });
      partner.close();
      await settle();

      const pushes = ctx.push.ofType('JOURNAL_UPDATED');
      expect(pushes.map((p) => p.token)).toEqual([c.b.pushToken]);
      expect(pushes[0].message.data).toMatchObject({
        dateId: id,
        deeplink: `alcong://journal/${id}`,
      });

      // 바로 다시 고쳐도 푸시는 한 번
      await http()
        .put(`/v1/journal/${id}/note`)
        .set(...auth(c.a))
        .send({ text: '파스타 또 먹고 싶다' })
        .expect(200);
      await http()
        .put(`/v1/journal/${id}/note`)
        .set(...auth(c.b))
        .send({ text: '나도!' })
        .expect(200);
      await settle();
      expect(ctx.push.ofType('JOURNAL_UPDATED').map((p) => p.token)).toEqual([
        c.b.pushToken,
        c.a.pushToken,
      ]);

      const page = await http()
        .get(`/v1/journal/${id}`)
        .set(...auth(c.a))
        .expect(200);
      expect(
        page.body.notes.map((n: { userId: string; text: string }) => [n.userId, n.text]),
      ).toEqual([
        [c.a.userId, '파스타 또 먹고 싶다'],
        [c.b.userId, '나도!'],
      ]);
      // 한마디는 페이지 version 과 무관
      expect(page.body.version).toBe(1);

      await http()
        .delete(`/v1/journal/${id}/note`)
        .set(...auth(c.a))
        .expect(204);
      expect(await ctx.prisma.journalNote.count()).toBe(1);
    });

    it('validates note length', async () => {
      const c = await createCouple(ctx);
      const { id } = await dateWithPhotos(c, '2026-12-10T03:00:00.000Z', 0);
      await http()
        .put(`/v1/journal/${id}/note`)
        .set(...auth(c.a))
        .send({ text: '   ' })
        .expect(400);
      await http()
        .put(`/v1/journal/${id}/note`)
        .set(...auth(c.a))
        .send({ text: '가'.repeat(JOURNAL_CONFIG.noteMaxLength + 1) })
        .expect(400);
    });
  });

  describe('attachments', () => {
    const add = (user: TestUser, id: string, body: Record<string, unknown>) =>
      http()
        .post(`/v1/journal/${id}/attachments`)
        .set(...auth(user))
        .send(body);

    it('lists sticker codes', async () => {
      const c = await createCouple(ctx);
      const res = await http()
        .get('/v1/journal/stickers')
        .set(...auth(c.a))
        .expect(200);
      expect(res.body.items).toEqual(STICKERS);
      expect(res.body.items.some((s: { category: string }) => s.category === 'MASCOT')).toBe(true);
    });

    it('adds, moves and deletes drawings and stickers', async () => {
      const c = await createCouple(ctx);
      const { id } = await dateWithPhotos(c, '2026-12-10T03:00:00.000Z', 0);
      const sticker = await add(c.a, id, {
        kind: 'STICKER',
        sticker: 'mascot_love',
        x: 0.2,
        y: 0.3,
        rotation: -15,
        scale: 1.5,
        z: 2,
      }).expect(201);
      expect(sticker.body).toEqual({
        id: expect.any(String),
        kind: 'STICKER',
        imageUrl: null,
        sticker: 'mascot_love',
        x: 0.2,
        y: 0.3,
        rotation: -15,
        scale: 1.5,
        z: 2,
        createdById: c.a.userId,
      });

      const drawingKey = await uploadKey(ctx, c.b, 'DRAWING');
      const drawing = await add(c.b, id, {
        kind: 'DRAWING',
        imageKey: drawingKey,
        x: 0.5,
        y: 0.5,
      }).expect(201);
      expect(drawing.body).toMatchObject({
        kind: 'DRAWING',
        imageUrl: expect.stringContaining(drawingKey),
        sticker: null,
        rotation: 0,
        scale: 1,
        z: 0,
      });

      const moved = await http()
        .patch(`/v1/journal/${id}/attachments/${sticker.body.id}`)
        .set(...auth(c.b))
        .send({ x: 0.9, z: 0 })
        .expect(200);
      expect(moved.body).toMatchObject({ x: 0.9, y: 0.3, scale: 1.5, z: 0 });

      const page = await http()
        .get(`/v1/journal/${id}`)
        .set(...auth(c.a))
        .expect(200);
      expect(page.body.attachments.map((a: { id: string }) => a.id)).toEqual([
        sticker.body.id,
        drawing.body.id,
      ]);

      await http()
        .delete(`/v1/journal/${id}/attachments/${drawing.body.id}`)
        .set(...auth(c.a))
        .expect(204);
      expect(ctx.storage.deleted).toContain(drawingKey);
      expect(await ctx.prisma.upload.count({ where: { key: drawingKey } })).toBe(0);
      const gone = await http()
        .delete(`/v1/journal/${id}/attachments/${drawing.body.id}`)
        .set(...auth(c.a))
        .expect(404);
      expect(gone.body.error.code).toBe('JOURNAL_ATTACHMENT_NOT_FOUND');
    });

    it('validates attachments', async () => {
      const c = await createCouple(ctx);
      const { id } = await dateWithPhotos(c, '2026-12-10T03:00:00.000Z', 0);
      await add(c.a, id, { kind: 'STICKER', sticker: 'unknown', x: 0.5, y: 0.5 }).expect(400);
      await add(c.a, id, { kind: 'STICKER', sticker: 'star', x: 1.5, y: 0.5 }).expect(400);
      await add(c.a, id, { kind: 'STICKER', sticker: 'star', x: 0.5, y: 0.5, scale: 6 }).expect(
        400,
      );
      await add(c.a, id, { kind: 'DRAWING', x: 0.5, y: 0.5 }).expect(400);
      const photoKey = await uploadKey(ctx, c.a, 'PHOTO');
      const wrong = await add(c.a, id, {
        kind: 'DRAWING',
        imageKey: photoKey,
        x: 0.5,
        y: 0.5,
      }).expect(400);
      expect(wrong.body.error.code).toBe('INVALID_UPLOAD_KEY');
    });

    it('limits attachments per page, also under concurrent requests', async () => {
      const c = await createCouple(ctx);
      const { id } = await dateWithPhotos(c, '2026-12-10T03:00:00.000Z', 0);
      const max = JOURNAL_CONFIG.attachmentsMax;
      for (let i = 0; i < max - 2; i++) {
        await add(c.a, id, { kind: 'STICKER', sticker: 'star', x: 0.1, y: 0.1 }).expect(201);
      }
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          add(c.b, id, { kind: 'STICKER', sticker: 'heart_red', x: 0.2, y: 0.2 }),
        ),
      );
      expect(results.filter((r) => r.status === 201)).toHaveLength(2);
      const rejected = results.filter((r) => r.status === 409);
      expect(rejected).toHaveLength(3);
      expect(rejected[0].body.error.code).toBe('JOURNAL_ATTACHMENT_LIMIT');
      expect(await ctx.prisma.journalAttachment.count()).toBe(max);
    });

    it('deletes drawing files when the date is deleted', async () => {
      const c = await createCouple(ctx);
      const { id } = await dateWithPhotos(c, '2026-12-10T03:00:00.000Z', 0);
      const drawingKey = await uploadKey(ctx, c.a, 'DRAWING');
      await add(c.a, id, { kind: 'DRAWING', imageKey: drawingKey, x: 0.5, y: 0.5 }).expect(201);
      await http()
        .delete(`/v1/dates/${id}`)
        .set(...auth(c.a))
        .expect(204);
      expect(ctx.storage.deleted).toContain(drawingKey);
      expect(await ctx.prisma.journalEntry.count()).toBe(0);
      expect(await ctx.prisma.journalAttachment.count()).toBe(0);
    });
  });

  describe('month', () => {
    it('summarizes the month with cover and pages in date order', async () => {
      const c = await createCouple(ctx);
      // KST 11-30 23:30 시작 → 11월
      await dateWithPhotos(c, '2026-11-30T14:30:00.000Z', 1);
      const dec10 = await dateWithPhotos(c, '2026-12-10T03:00:00.000Z', 2);
      const dec3 = await dateWithPhotos(c, '2026-12-03T03:00:00.000Z', 1);
      await ctx.prisma.dateSession.update({ where: { id: dec10.id }, data: { distanceM: 3000 } });
      await ctx.prisma.dateSession.update({ where: { id: dec3.id }, data: { distanceM: 1200 } });
      await ctx.prisma.dateStay.createMany({
        data: ['카페', '식당', '카페', '공원', '영화관'].map((placeName, seq) => ({
          sessionId: dec10.id,
          seq,
          lat: 37.5,
          lng: 127,
          arrivedAt: new Date('2026-12-10T03:00:00.000Z'),
          leftAt: new Date('2026-12-10T03:30:00.000Z'),
          durationSec: 1800,
          placeName,
        })),
      });
      await patchPage(c.a, dec10.id, {
        version: 1,
        title: '크리스마스 마켓',
        coverPhotoId: dec10.photoIds[1],
      }).expect(200);
      await http()
        .put(`/v1/journal/${dec10.id}/note`)
        .set(...auth(c.b))
        .send({ text: '추웠지만 좋았다' })
        .expect(200);

      const res = await http()
        .get('/v1/journal?month=2026-12')
        .set(...auth(c.a))
        .expect(200);
      expect(res.body).toMatchObject({
        month: '2026-12',
        dateCount: 2,
        totalDistanceM: 4200,
        photoCount: 3,
        coverThumbUrl: expect.stringContaining('_thumb.jpg'),
      });
      expect(res.body.pages).toEqual([
        {
          dateId: dec3.id,
          localDate: '2026-12-03',
          title: null,
          coverThumbUrl: expect.stringContaining('_thumb.jpg'),
          placeNames: [],
          photoCount: 1,
          noteCount: 0,
        },
        {
          dateId: dec10.id,
          localDate: '2026-12-10',
          title: '크리스마스 마켓',
          coverThumbUrl: expect.stringContaining('_thumb.jpg'),
          placeNames: ['카페', '식당', '공원'],
          photoCount: 2,
          noteCount: 1,
        },
      ]);
      // 표지 = 그 달 첫 페이지의 대표 사진
      expect(res.body.coverThumbUrl).toBe(res.body.pages[0].coverThumbUrl);

      // 데이트 목록의 대표 사진도 수첩 대표 사진을 따른다
      const cover = await ctx.prisma.datePhoto.findUniqueOrThrow({
        where: { id: dec10.photoIds[1] },
      });
      const list = await http()
        .get('/v1/dates?month=2026-12')
        .set(...auth(c.a))
        .expect(200);
      const item = list.body.items.find((d: { id: string }) => d.id === dec10.id);
      expect(item.coverThumbUrl).toContain(cover.thumbKey);

      const nov = await http()
        .get('/v1/journal?month=2026-11')
        .set(...auth(c.a))
        .expect(200);
      expect(nov.body.dateCount).toBe(1);
      await http()
        .get('/v1/journal')
        .set(...auth(c.a))
        .expect(400);
    });
  });
});
