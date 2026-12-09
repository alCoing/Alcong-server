import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MessageType, Sticker } from '@prisma/client';
import { IsEnum, IsString, IsUUID, Length, MaxLength, ValidateIf } from 'class-validator';
import { CursorQueryDto } from '../../../common/pagination/cursor-page';
import { CHAT_CONFIG } from '../../../config/chat';
import { DrawingDto } from '../../drawings/dto/drawing.dto';

/** REST POST /chat/messages 와 소켓 chat:send 가 같은 payload */
export class SendMessageDto {
  @ApiProperty({
    format: 'uuid',
    description: '클라이언트 생성 ID. 같은 값으로 다시 보내면 한 개만 저장',
  })
  @IsUUID()
  clientMessageId: string;

  @ApiProperty({ enum: MessageType, example: MessageType.TEXT })
  @IsEnum(MessageType)
  type: MessageType;

  @ApiPropertyOptional({ description: 'TEXT 필수', maxLength: CHAT_CONFIG.textMaxLength })
  @ValidateIf((o: SendMessageDto) => o.type === MessageType.TEXT || o.text !== undefined)
  @IsString()
  @Length(1, CHAT_CONFIG.textMaxLength)
  text?: string;

  @ApiPropertyOptional({ description: 'PHOTO 필수: PHOTO 용도로 업로드한 키' })
  @ValidateIf((o: SendMessageDto) => o.type === MessageType.PHOTO || o.photoKey !== undefined)
  @IsString()
  @MaxLength(512)
  photoKey?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'DRAWING 필수: 공유할 그림(오늘의 주제 그림 제외)',
  })
  @ValidateIf((o: SendMessageDto) => o.type === MessageType.DRAWING || o.drawingId !== undefined)
  @IsUUID()
  drawingId?: string;

  @ApiPropertyOptional({ enum: Sticker, description: 'STICKER 필수' })
  @ValidateIf((o: SendMessageDto) => o.type === MessageType.STICKER || o.sticker !== undefined)
  @IsEnum(Sticker)
  sticker?: Sticker;
}

export class MessageDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  clientMessageId: string;

  @ApiProperty({ format: 'uuid' })
  senderId: string;

  @ApiProperty({ enum: MessageType })
  type: MessageType;

  @ApiProperty({ nullable: true, type: String })
  text: string | null;

  @ApiProperty({ nullable: true, type: String, description: '사진 presigned URL' })
  photoUrl: string | null;

  @ApiProperty({ nullable: true, type: DrawingDto })
  drawing: DrawingDto | null;

  @ApiProperty({ nullable: true, enum: Sticker })
  sticker: Sticker | null;

  @ApiProperty()
  createdAt: Date;
}

export class ListMessagesQueryDto extends CursorQueryDto {}

export class MessagePageDto {
  @ApiProperty({ type: [MessageDto], description: '최신 → 과거' })
  items: MessageDto[];

  @ApiProperty({ nullable: true, type: String })
  nextCursor: string | null;

  @ApiProperty({ nullable: true, type: String, description: '내가 마지막으로 읽은 메시지' })
  myLastReadMessageId: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: '상대가 마지막으로 읽은 메시지. 이후 내 메시지에 "1" 표시',
  })
  partnerLastReadMessageId: string | null;
}

export class MarkReadDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  lastReadMessageId: string;
}

export class ReadStateDto {
  @ApiProperty({
    format: 'uuid',
    description: '저장된 읽음 위치. 더 과거 메시지를 보내면 기존 위치 그대로',
  })
  lastReadMessageId: string;
}

export class LatestChatDto {
  @ApiProperty({ format: 'uuid' })
  messageId: string;

  @ApiProperty({ format: 'uuid' })
  senderId: string;

  @ApiProperty({ enum: MessageType })
  type: MessageType;

  @ApiProperty({
    example: '오늘 주제 재밌다 ㅋㅋ',
    description: '미리보기 문구 (사진·그림은 "사진을 보냈어요" 등, 스티커는 문구)',
  })
  preview: string;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({ example: 2, description: '내가 안 읽은 상대 메시지 수' })
  unreadCount: number;
}
