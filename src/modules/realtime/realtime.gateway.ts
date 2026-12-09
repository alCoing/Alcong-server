import { Logger } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Namespace, Socket } from 'socket.io';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { AccessTokenService } from '../auth/access-token.service';
import { coupleRoom, RealtimeService, userRoom } from './realtime.service';

export interface SocketData {
  user: AuthUser;
  coupleId: string | null;
}

export type AppSocket = Socket<Record<string, never>, Record<string, never>, never, SocketData>;

/**
 * 네임스페이스 /rt. 연결 시 auth.token 으로 access token 검증, 실패하면 연결 거부.
 * 연결되면 user:{userId} 방과 (커플이 있으면) couple:{coupleId} 방에 넣는다.
 */
@WebSocketGateway({ namespace: '/rt', cors: { origin: true } })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  private readonly namespace: Namespace;

  constructor(
    private readonly tokens: AccessTokenService,
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  afterInit(namespace: Namespace): void {
    this.realtime.attach(namespace);
    namespace.use((socket, next) => {
      void this.authenticate(socket as AppSocket)
        .then(() => next())
        .catch(() => next(new Error('UNAUTHORIZED')));
    });
  }

  async handleConnection(socket: AppSocket): Promise<void> {
    const { user, coupleId } = socket.data;
    await socket.join(userRoom(user.userId));
    if (coupleId) await socket.join(coupleRoom(coupleId));
    this.logger.debug(`socket connected user=${user.userId}`);
  }

  private async authenticate(socket: AppSocket): Promise<void> {
    const auth = socket.handshake.auth as { token?: unknown };
    if (typeof auth.token !== 'string') throw new Error('missing token');
    const user = this.tokens.verify(auth.token);
    const found = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { memberships: { where: { active: true }, select: { coupleId: true } } },
    });
    if (!found) throw new Error('user not found');
    socket.data.user = user;
    socket.data.coupleId = found.memberships[0]?.coupleId ?? null;
  }
}
