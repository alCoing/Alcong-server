import { parseDuration } from './duration';

describe('parseDuration', () => {
  it('parses units', () => {
    expect(parseDuration('15m')).toBe(900_000);
    expect(parseDuration('30d')).toBe(2_592_000_000);
  });

  it('rejects invalid input', () => {
    expect(() => parseDuration('15 minutes')).toThrow();
  });
});
