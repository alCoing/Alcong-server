import request from 'supertest';
import { createTestApp, TestContext } from '../utils/test-app';

describe('Health (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('GET /v1/health reports db and redis up', async () => {
    const res = await request(ctx.app.getHttpServer()).get('/v1/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', db: 'up', redis: 'up' });
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('returns error format for unknown routes', async () => {
    const res = await request(ctx.app.getHttpServer()).get('/v1/nope').expect(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: expect.any(String), details: {} },
    });
  });
});
