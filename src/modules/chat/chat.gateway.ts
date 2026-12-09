import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { PrismaService } from '../../prisma/prisma.service';
import type { AppSocket } from '../realtime/realtime.gateway';
import { requireSocketCouple } from '../realtime/socket-couple';
import { validatePayload, WsAck, wsAck } from '../realtime/ws-ack';
import { ChatService } from './chat.service';
import { MarkReadDto, MessageDto, ReadStateDto, SendMessageDto } from './dto/chat.dto';

@WebSocketGateway({ namespace: '/rt' })
export class ChatGateway {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
  ) {}

  /** ack { ok, message } — REST POST /chat/messages 와 같은 로직(멱등) */
  @SubscribeMessage('chat:send')
  send(
    @ConnectedSocket() socket: AppSocket,
    @MessageBody() body: unknown,
  ): Promise<WsAck & { message?: MessageDto }> {
    return wsAck(async () => {
      const dto = await validatePayload(SendMessageDto, body);
      const couple = await requireSocketCouple(this.prisma, socket.data.user.userId);
      return { message: await this.chat.send(couple, dto) };
    });
  }

  /** ack { ok, lastReadMessageId } */
  @SubscribeMessage('chat:read')
  read(
    @ConnectedSocket() socket: AppSocket,
    @MessageBody() body: unknown,
  ): Promise<WsAck & Partial<ReadStateDto>> {
    return wsAck(async () => {
      const dto = await validatePayload(MarkReadDto, body);
      const couple = await requireSocketCouple(this.prisma, socket.data.user.userId);
      return this.chat.markRead(couple, dto.lastReadMessageId);
    });
  }

  @SubscribeMessage('chat:typing')
  typing(@ConnectedSocket() socket: AppSocket): Promise<WsAck> {
    return wsAck(async () => {
      const couple = await requireSocketCouple(this.prisma, socket.data.user.userId);
      this.chat.typing(couple);
    });
  }
}
