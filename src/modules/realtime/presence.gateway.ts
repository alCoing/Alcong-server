import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { IsBoolean } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { PresenceService } from './presence.service';
import type { AppSocket } from './realtime.gateway';
import { requireSocketCouple } from './socket-couple';
import { validatePayload, WsAck, wsAck } from './ws-ack';

export class TopicCanvasPayload {
  @IsBoolean()
  inCanvas: boolean;
}

@WebSocketGateway({ namespace: '/rt' })
export class PresenceGateway {
  constructor(
    private readonly prisma: PrismaService,
    private readonly presence: PresenceService,
  ) {}

  /** 오늘의 주제 캔버스 입장/퇴장 → 상대에게 "그리는 중…" */
  @SubscribeMessage('presence:topic_canvas')
  topicCanvas(@ConnectedSocket() socket: AppSocket, @MessageBody() body: unknown): Promise<WsAck> {
    return wsAck(async () => {
      const { inCanvas } = await validatePayload(TopicCanvasPayload, body);
      const couple = await requireSocketCouple(this.prisma, socket.data.user.userId);
      await this.presence.setTopicCanvas(couple, socket.id, inCanvas);
    });
  }
}
