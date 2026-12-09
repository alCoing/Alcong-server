import { Injectable } from '@nestjs/common';
import { Namespace } from 'socket.io';

export const userRoom = (userId: string): string => `user:${userId}`;
export const coupleRoom = (coupleId: string): string => `couple:${coupleId}`;
/** 'couple:{coupleId}' 방 이름이면 coupleId, 아니면 null */
export const coupleIdOfRoom = (room: string): string | null => {
  const match = /^couple:([^:]+)$/.exec(room);
  return match ? match[1] : null;
};
/** 'couple:{coupleId}:canvas' 방 이름이면 coupleId, 아니면 null */
export const coupleIdOfCanvasRoom = (room: string): string | null => {
  const match = /^couple:([^:]+):canvas$/.exec(room);
  return match ? match[1] : null;
};
export const canvasRoom = (coupleId: string): string => `couple:${coupleId}:canvas`;

/**
 * 서비스 계층에서 소켓 이벤트를 보내는 창구.
 * 게이트웨이가 초기화될 때 서버를 연결한다.
 */
@Injectable()
export class RealtimeService {
  private server: Namespace | undefined;

  attach(server: Namespace): void {
    this.server = server;
  }

  emitToUser(userId: string, event: string, payload: unknown): void {
    this.server?.to(userRoom(userId)).emit(event, payload);
  }

  emitToSocket(socketId: string, event: string, payload: unknown): void {
    this.server?.to(socketId).emit(event, payload);
  }

  emitToCouple(coupleId: string, event: string, payload: unknown, exceptUserId?: string): void {
    if (!this.server) return;
    const target = this.server.to(coupleRoom(coupleId));
    (exceptUserId ? target.except(userRoom(exceptUserId)) : target).emit(event, payload);
  }

  /** 캔버스 방에 보낸다. exceptSocketId 는 보낸 소켓 제외, exceptUserId 는 그 사용자의 모든 기기 제외 */
  emitToCanvas(
    coupleId: string,
    event: string,
    payload: unknown,
    except: { socketId?: string; userId?: string } = {},
  ): void {
    if (!this.server) return;
    const excluded = [except.socketId, except.userId ? userRoom(except.userId) : undefined].filter(
      (room): room is string => room !== undefined,
    );
    this.server.to(canvasRoom(coupleId)).except(excluded).emit(event, payload);
  }

  /** 모든 인스턴스에 연결된 소켓 ID (Redis adapter 로 조회) */
  async liveSocketIds(): Promise<Set<string>> {
    if (!this.server) throw new Error('realtime server is not attached');
    const sockets = await this.server.fetchSockets();
    return new Set(sockets.map((s) => s.id));
  }

  /** 캔버스 방을 비운다 (세션 종료) */
  closeCanvas(coupleId: string): void {
    this.server?.in(canvasRoom(coupleId)).socketsLeave(canvasRoom(coupleId));
  }

  /** 두 사용자의 모든 소켓을 커플 방에 넣는다 */
  joinCouple(coupleId: string, userIds: string[]): void {
    for (const userId of userIds) {
      this.server?.in(userRoom(userId)).socketsJoin(coupleRoom(coupleId));
    }
  }

  /** 커플 방과 캔버스 방에서 모두 내보낸다 */
  leaveCouple(coupleId: string): void {
    this.server
      ?.in(coupleRoom(coupleId))
      .socketsLeave([coupleRoom(coupleId), canvasRoom(coupleId)]);
  }
}
