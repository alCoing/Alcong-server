import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { IsBoolean } from 'class-validator';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { findCoupleContext } from '../../common/guards/couple-member.guard';
import { PrismaService } from '../../prisma/prisma.service';
import { PresenceService } from './presence.service';
import type { AppSocket } from './realtime.gateway';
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
      const couple = await findCoupleContext(this.prisma, socket.data.user.userId);
      if (!couple) throw new AppException(ErrorCode.COUPLE_NOT_FOUND);
      await this.presence.setTopicCanvas(couple, socket.id, inCanvas);
    });
  }
}
