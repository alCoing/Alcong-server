import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { PhotoImageService } from '../../src/modules/dates/photos/photo-image.service';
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
const START = new Date('2026-12-10T03:00:00.000Z');
const minute = (m: number): string => new Date(START.getTime() + m * MIN).toISOString();

/** GPS EXIF 가 들어 있는 2000x1000 JPEG */
function jpegWithGps(): Promise<Buffer> {
  return sharp({ create: { width: 2000, height: 1000, channels: 3, background: '#f4a' } })
    .jpeg()
    .withExif({
      IFD0: { Make: 'AlcongTestCam' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '37/1 32/1 4020/100',
        GPSLongitudeRef: 'E',
        GPSLongitude: '127/1 3/1 2052/100',
      },
    })
    .toBuffer();
}

describe('Date photos (e2e)', () => {
  let ctx: TestContext;
  let c: TestCouple;
  let dateId: string;
  let original: Buffer;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
    original = await jpegWithGps();
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
    ctx.clock.set(START);
    c = await createCouple(ctx);
    dateId = (
      await http()
        .post('/v1/dates')
        .set(...auth(c.a))
        .expect(201)
    ).body.id;
    ctx.clock.set(new Date(START.getTime() + 120 * MIN));
    renewTokens(ctx, c.a, c.b);
  });

  afterAll(async () => {
    await ctx.close();
  });

  /** presign → 가짜 스토리지에 원본 넣기 → 키 */
  async function uploaded(user: TestUser): Promise<string> {
    const key = await uploadKey(ctx, user, 'DATE_PHOTO');
    ctx.storage.put(key, original);
    return key;
  }

  const addPhoto = (user: TestUser, body: Record<string, unknown>, id = dateId) =>
    http()
      .post(`/v1/dates/${id}/photos`)
      .set(...auth(user))
      .send(body);

  const uploadPoints = (user: TestUser, points: Array<[number, number, number]>) =>
    http()
      .post(`/v1/dates/${dateId}/locations`)
      .set(...auth(user))
      .send({
        points: points.map(([m, lat, lng]) => ({
          clientPointId: randomUUID(),
          lat,
          lng,
          accuracy: 5,
          recordedAt: minute(m),
        })),
      })
      .expect(200);

  async function waitImage(id: string): Promise<string> {
    for (let i = 0; i < 100; i++) {
      const row = await ctx.prisma.datePhoto.findUniqueOrThrow({ where: { id } });
      if (row.imageStatus !== 'PENDING') return row.imageStatus;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('image did not finish');
  }

  it('registers a photo with EXIF location, notifies the partner and makes EXIF-free images', async () => {
    const partner = await socketClient(ctx, c.b.accessToken);
    const event = partner.next('date:photos_added');
    const key = await uploaded(c.a);

    const res = await addPhoto(c.a, {
      clientAssetId: 'asset-1',
      key,
      takenAt: minute(30),
      lat: 37.5445,
      lng: 127.0557,
    }).expect(201);
    expect(res.body).toMatchObject({
      dateId,
      uploaderId: c.a.userId,
      takenAt: minute(30),
      lat: 37.5445,
      lng: 127.0557,
      locationSource: 'EXIF',
      imageStatus: 'PENDING',
      thumbUrl: null,
      displayUrl: null,
    });
    expect(JSON.stringify(res.body)).not.toContain(key);
    expect(await event).toEqual({ dateId, photoIds: [res.body.id] });
    partner.close();

    expect(await waitImage(res.body.id)).toBe('READY');
    const row = await ctx.prisma.datePhoto.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row).toMatchObject({ width: 2000, height: 1000 });

    const thumb = ctx.storage.bodies.get(row.thumbKey ?? '');
    const display = ctx.storage.bodies.get(row.displayKey ?? '');
    expect(thumb?.contentType).toBe('image/jpeg');
    const thumbMeta = await sharp(thumb?.body).metadata();
    const displayMeta = await sharp(display?.body).metadata();
    expect([thumbMeta.width, thumbMeta.height]).toEqual([512, 256]);
    expect([displayMeta.width, displayMeta.height]).toEqual([1600, 800]);
    // 원본에는 EXIF(GPS)가 있고, 만든 이미지에는 없다
    expect((await sharp(original).metadata()).exif).toBeDefined();
    expect(thumbMeta.exif).toBeUndefined();
    expect(displayMeta.exif).toBeUndefined();
    expect(thumb?.body.includes('AlcongTestCam')).toBe(false);
  });

  it('estimates location from my track, then the partner track, else NONE', async () => {
    await uploadPoints(c.a, [
      [10, 37.5, 127.0],
      [20, 37.51, 127.01],
    ]);
    await uploadPoints(c.b, [[60, 37.6, 127.1]]);

    const mine = await addPhoto(c.a, {
      clientAssetId: 'a1',
      key: await uploaded(c.a),
      takenAt: minute(18),
    }).expect(201);
    expect(mine.body).toMatchObject({ lat: 37.51, lng: 127.01, locationSource: 'ROUTE' });

    // 상대(b)는 자기 트랙의 60분 포인트가 가장 가깝다
    const partnerTrack = await addPhoto(c.b, {
      clientAssetId: 'b1',
      key: await uploaded(c.b),
      takenAt: minute(55),
    }).expect(201);
    expect(partnerTrack.body).toMatchObject({ lat: 37.6, lng: 127.1, locationSource: 'ROUTE' });

    const far = await addPhoto(c.a, {
      clientAssetId: 'a2',
      key: await uploaded(c.a),
      takenAt: minute(45),
    }).expect(201);
    expect(far.body).toMatchObject({ lat: null, lng: null, locationSource: 'NONE' });
  });

  it('falls back to the partner track when I have no points', async () => {
    await uploadPoints(c.a, [[40, 37.55, 127.05]]);
    const res = await addPhoto(c.b, {
      clientAssetId: 'b1',
      key: await uploaded(c.b),
      takenAt: minute(42),
    }).expect(201);
    expect(res.body).toMatchObject({ lat: 37.55, lng: 127.05, locationSource: 'ROUTE' });
  });

  it('rejects photos taken outside the date (±30 min)', async () => {
    const key = await uploaded(c.a);
    await addPhoto(c.a, { clientAssetId: 'early-ok', key, takenAt: minute(-30) }).expect(201);
    const early = await addPhoto(c.a, {
      clientAssetId: 'too-early',
      key: await uploaded(c.a),
      takenAt: minute(-31),
    }).expect(422);
    expect(early.body.error.code).toBe('PHOTO_OUT_OF_DATE_RANGE');

    await http()
      .post(`/v1/dates/${dateId}/end`)
      .set(...auth(c.a))
      .expect(200);
    ctx.clock.advanceHours(5);
    renewTokens(ctx, c.a);
    await addPhoto(c.a, {
      clientAssetId: 'late-ok',
      key: await uploaded(c.a),
      takenAt: minute(150),
    }).expect(201);
    await addPhoto(c.a, {
      clientAssetId: 'too-late',
      key: await uploaded(c.a),
      takenAt: minute(151),
    }).expect(422);
  });

  it('returns the existing photo for the same clientAssetId, also when sent concurrently', async () => {
    const key = await uploaded(c.a);
    const body = { clientAssetId: 'same', key, takenAt: minute(5) };
    const results = await Promise.all([
      addPhoto(c.a, body),
      addPhoto(c.a, body),
      addPhoto(c.a, body),
    ]);
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.every((r) => r.status === 201 || r.status === 200)).toBe(true);
    expect(await ctx.prisma.datePhoto.count()).toBe(1);

    // 상대는 같은 기기 ID 를 따로 쓸 수 있다
    await addPhoto(c.b, { ...body, key: await uploaded(c.b) }).expect(201);
  });

  it('validates the upload key and fields', async () => {
    const partnerKey = await uploaded(c.b);
    const stolen = await addPhoto(c.a, {
      clientAssetId: 'x',
      key: partnerKey,
      takenAt: minute(5),
    }).expect(400);
    expect(stolen.body.error.code).toBe('INVALID_UPLOAD_KEY');

    const chatKey = await uploadKey(ctx, c.a, 'PHOTO');
    await addPhoto(c.a, { clientAssetId: 'y', key: chatKey, takenAt: minute(5) }).expect(400);

    const res = await addPhoto(c.a, {
      clientAssetId: 'z',
      key: await uploaded(c.a),
      takenAt: minute(5),
      lat: 37.5,
    }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('only accepts JPEG/PNG/WebP for DATE_PHOTO', async () => {
    const res = await http()
      .post('/v1/uploads/presign')
      .set(...auth(c.a))
      .send({ purpose: 'DATE_PHOTO', contentType: 'image/heic' })
      .expect(400);
    expect(res.body.error.code).toBe('UNSUPPORTED_CONTENT_TYPE');
  });

  it('lets only the uploader delete a photo and removes its files', async () => {
    const res = await addPhoto(c.a, {
      clientAssetId: 'del',
      key: await uploaded(c.a),
      takenAt: minute(5),
    }).expect(201);
    await waitImage(res.body.id);
    const row = await ctx.prisma.datePhoto.findUniqueOrThrow({ where: { id: res.body.id } });

    const forbidden = await http()
      .delete(`/v1/dates/${dateId}/photos/${res.body.id}`)
      .set(...auth(c.b))
      .expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    const other = await createCouple(ctx);
    renewTokens(ctx, other.a);
    const hidden = await http()
      .delete(`/v1/dates/${dateId}/photos/${res.body.id}`)
      .set(...auth(other.a))
      .expect(404);
    expect(hidden.body.error.code).toBe('DATE_NOT_FOUND');
    await addPhoto(other.a, {
      clientAssetId: 'other',
      key: await uploaded(other.a),
      takenAt: minute(5),
    }).expect(404);

    await http()
      .delete(`/v1/dates/${dateId}/photos/${res.body.id}`)
      .set(...auth(c.a))
      .expect(204);
    expect(await ctx.prisma.datePhoto.count()).toBe(0);
    expect(ctx.storage.deleted).toEqual(
      expect.arrayContaining([row.originalKey, row.thumbKey, row.displayKey]),
    );
    const missing = await http()
      .delete(`/v1/dates/${dateId}/photos/${res.body.id}`)
      .set(...auth(c.a))
      .expect(404);
    expect(missing.body.error.code).toBe('DATE_PHOTO_NOT_FOUND');
  });

  it('marks the image FAILED when the original cannot be processed', async () => {
    const key = await uploadKey(ctx, c.a, 'DATE_PHOTO');
    ctx.storage.put(key, Buffer.from('not an image'));
    const res = await addPhoto(c.a, { clientAssetId: 'broken', key, takenAt: minute(5) }).expect(
      201,
    );
    const images = ctx.app.get(PhotoImageService);
    await expect(images.generate(res.body.id)).rejects.toThrow();
    await images.markFailed(res.body.id);
    const row = await ctx.prisma.datePhoto.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row.imageStatus).toBe('FAILED');
    expect(row.thumbKey).toBeNull();
    await settle();
  });
});
