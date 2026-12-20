import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsOptional, IsUUID } from 'class-validator';
import { CursorQueryDto, MAX_PAGE_LIMIT } from '../../../common/pagination/cursor-page';
import { NotificationType } from '../notification-types';

export class ListNotificationsQueryDto extends CursorQueryDto {}

export class NotificationItemDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: NotificationType })
  type: NotificationType;

  @ApiProperty({ example: '자기가 수첩에 한마디 남겼어요' })
  title: string;

  @ApiProperty({ example: '우리들의 만남에서 확인해보세요' })
  body: string;

  @ApiProperty({ nullable: true, type: String, example: 'alcong://journal/{dateId}' })
  deeplink: string | null;

  @ApiProperty()
  read: boolean;

  @ApiProperty()
  createdAt: Date;
}

export class NotificationPageDto {
  @ApiProperty({ type: [NotificationItemDto], description: '최신순' })
  items: NotificationItemDto[];

  @ApiProperty({ nullable: true, type: String })
  nextCursor: string | null;

  @ApiProperty({ example: 3, description: '안 읽은 알림 수' })
  unreadCount: number;
}

export class MarkNotificationsReadDto {
  @ApiPropertyOptional({ type: [String], description: '없으면 전체 읽음' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_PAGE_LIMIT)
  @IsUUID('4', { each: true })
  ids?: string[];
}

export class UnreadCountDto {
  @ApiProperty({ example: 0 })
  unreadCount: number;
}
