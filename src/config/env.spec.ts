import { validateEnv } from './env';

describe('validateEnv', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    REDIS_URL: 'redis://localhost:6379',
    JWT_ACCESS_SECRET: 'access-secret-0123456789',
    JWT_REFRESH_SECRET: 'refresh-secret-0123456789',
  };

  it('applies defaults', () => {
    const env = validateEnv(base);
    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.JWT_ACCESS_TTL).toBe('15m');
    expect(env.JWT_REFRESH_TTL).toBe('30d');
  });

  it('splits GOOGLE_CLIENT_IDS', () => {
    expect(validateEnv({ ...base, GOOGLE_CLIENT_IDS: 'a, b,,c' }).GOOGLE_CLIENT_IDS).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('throws on missing required values', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
  });
});
