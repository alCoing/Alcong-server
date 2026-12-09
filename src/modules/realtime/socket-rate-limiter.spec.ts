import { AppException } from '../../common/errors/app.exception';
import { SocketRateLimiter } from './socket-rate-limiter';

describe('SocketRateLimiter', () => {
  const base = Date.parse('2026-12-10T03:00:00.000Z');

  it('allows up to the limit within one second and resets on the next second', () => {
    const limiter = new SocketRateLimiter();
    const socket = {};
    for (let i = 0; i < 3; i++) limiter.hit(socket, 'cursor', 3, base + i * 100);
    expect(() => limiter.hit(socket, 'cursor', 3, base + 900)).toThrow(AppException);
    expect(() => limiter.hit(socket, 'cursor', 3, base + 1000)).not.toThrow();
  });

  it('counts each socket and event separately', () => {
    const limiter = new SocketRateLimiter();
    const a = {};
    const b = {};
    limiter.hit(a, 'cursor', 1, base);
    expect(() => limiter.hit(b, 'cursor', 1, base)).not.toThrow();
    expect(() => limiter.hit(a, 'points', 1, base)).not.toThrow();
    expect(() => limiter.hit(a, 'cursor', 1, base)).toThrow(AppException);
  });
});
