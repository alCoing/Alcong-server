import request from 'supertest';
import { auth, createCouple, createUser, uploadKey } from '../utils/factories';
import { createTestApp, resetState, TestContext } from '../utils/test-app';

describe('Uploads (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetState(ctx.prisma, ctx.redis);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('issues an unguessable couple-scoped key and a presigned PUT URL', async () => {
    const { coupleId, a } = await createCouple(ctx);
    const res = await http()
      .post('/v1/uploads/presign')
      .set(...auth(a))
      .send({ purpose: 'DRAWING', contentType: 'image/png' })
      .expect(201);
    expect(res.body.key).toMatch(new RegExp(`^couples/${coupleId}/drawings/[0-9a-f-]{36}\\.png$`));
    expect(res.body.uploadUrl).toContain('op=put');
    expect(new Date(res.body.expiresAt).getTime()).toBeGreaterThan(ctx.clock.now().getTime());
  });

  it('uses a -mono suffix for lockscreen mono images and json for strokes', async () => {
    const { a } = await createCouple(ctx);
    expect(await uploadKey(ctx, a, 'DRAWING_MONO')).toMatch(/-mono\.png$/);
    expect(await uploadKey(ctx, a, 'STROKES')).toMatch(/\/strokes\/.+\.json$/);
  });

  it('rejects content types not allowed for the purpose', async () => {
    const { a } = await createCouple(ctx);
    const res = await http()
      .post('/v1/uploads/presign')
      .set(...auth(a))
      .send({ purpose: 'DRAWING', contentType: 'image/jpeg' })
      .expect(400);
    expect(res.body.error.code).toBe('UNSUPPORTED_CONTENT_TYPE');
  });

  it('allows PROFILE without a couple but not couple purposes', async () => {
    const user = await createUser(ctx);
    const key = await uploadKey(ctx, user, 'PROFILE');
    expect(key).toMatch(new RegExp(`^users/${user.userId}/profile/`));
    const res = await http()
      .post('/v1/uploads/presign')
      .set(...auth(user))
      .send({ purpose: 'DRAWING', contentType: 'image/png' })
      .expect(404);
    expect(res.body.error.code).toBe('COUPLE_NOT_FOUND');
  });

  it('PATCH /me accepts only my own PROFILE key and returns a presigned URL', async () => {
    const a = await createUser(ctx);
    const b = await createUser(ctx);
    const key = await uploadKey(ctx, a, 'PROFILE');
    const res = await http()
      .patch('/v1/me')
      .set(...auth(a))
      .send({ profileImageKey: key })
      .expect(200);
    expect(res.body.profileImageUrl).toContain(key);

    const stolen = await http()
      .patch('/v1/me')
      .set(...auth(b))
      .send({ profileImageKey: key });
    expect(stolen.status).toBe(400);
    expect(stolen.body.error.code).toBe('INVALID_UPLOAD_KEY');
  });

  it('PATCH /couple photoKey requires a COUPLE_PHOTO key of this couple', async () => {
    const one = await createCouple(ctx);
    const key = await uploadKey(ctx, one.a, 'COUPLE_PHOTO');
    const res = await http()
      .patch('/v1/couple')
      .set(...auth(one.a))
      .send({ photoKey: key })
      .expect(200);
    expect(res.body.photoUrl).toContain(key);

    const wrongPurpose = await uploadKey(ctx, one.a, 'DRAWING');
    await http()
      .patch('/v1/couple')
      .set(...auth(one.a))
      .send({ photoKey: wrongPurpose })
      .expect(400);
  });
});
