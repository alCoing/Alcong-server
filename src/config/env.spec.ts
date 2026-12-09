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

  it('rejects weak or example secrets in production', () => {
    const prod = { ...base, NODE_ENV: 'production' };
    expect(() => validateEnv(prod)).toThrow(/JWT_ACCESS_SECRET/);
    expect(() =>
      validateEnv({
        ...prod,
        JWT_ACCESS_SECRET: 'change-me-access-secret-0123456789abcdef',
        JWT_REFRESH_SECRET: 'r'.repeat(40),
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);
    const same = 's'.repeat(40);
    expect(() =>
      validateEnv({ ...prod, JWT_ACCESS_SECRET: same, JWT_REFRESH_SECRET: same }),
    ).toThrow(/JWT_REFRESH_SECRET/);
    expect(
      validateEnv({
        ...prod,
        JWT_ACCESS_SECRET: 'a'.repeat(40),
        JWT_REFRESH_SECRET: 'b'.repeat(40),
      }).NODE_ENV,
    ).toBe('production');
  });

  it('throws on missing required values', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
  });
});
