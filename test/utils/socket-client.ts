import { io, Socket } from 'socket.io-client';
import { TestContext } from './test-app';

export interface TestSocket {
  socket: Socket;
  /** 다음 이벤트를 기다린다 */
  next<T = unknown>(event: string, timeoutMs?: number): Promise<T>;
  /** 이미 받은 첫 이벤트, 아직 없으면 기다린다 (접속 직후 서버가 보내는 이벤트용) */
  first<T = unknown>(event: string, timeoutMs?: number): Promise<T>;
  /** 지금까지 받은 이벤트 payload 전부 */
  received(event: string): unknown[];
  /** ack 응답을 받는 emit */
  emit<T = { ok: boolean; error?: { code: string } }>(event: string, payload?: unknown): Promise<T>;
  close(): void;
}

/** access token 으로 /rt 에 접속한 테스트 소켓 */
export async function socketClient(ctx: TestContext, token: string): Promise<TestSocket> {
  const socket = io(`${ctx.baseUrl}/rt`, {
    auth: { token },
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
  });
  const log = new Map<string, unknown[]>();
  socket.onAny((event: string, payload: unknown) => {
    log.set(event, [...(log.get(event) ?? []), payload]);
  });

  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', (err) => reject(err));
  });

  return {
    socket,
    next: <T>(event: string, timeoutMs = 3000) =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timeout waiting ${event}`)), timeoutMs);
        socket.once(event, (payload: T) => {
          clearTimeout(timer);
          resolve(payload);
        });
      }),
    first: <T>(event: string, timeoutMs = 3000) => {
      const got = log.get(event);
      if (got && got.length > 0) return Promise.resolve(got[0] as T);
      return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timeout waiting ${event}`)), timeoutMs);
        socket.once(event, (payload: T) => {
          clearTimeout(timer);
          resolve(payload);
        });
      });
    },
    received: (event) => log.get(event) ?? [],
    emit: <T>(event: string, payload?: unknown) =>
      socket.timeout(3000).emitWithAck(event, payload) as Promise<T>,
    close: () => socket.close(),
  };
}

/** 이벤트가 오지 않아야 할 때 잠깐 기다린다 */
export function settle(ms = 200): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
