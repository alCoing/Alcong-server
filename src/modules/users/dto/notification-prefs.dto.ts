import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationPref } from '@prisma/client';
import { IsBoolean, IsOptional } from 'class-validator';

export class NotificationPrefsDto {
  @ApiProperty({ description: '그림 도착' })
  drawing: boolean;

  @ApiProperty({ description: '채팅' })
  chat: boolean;

  @ApiProperty({ description: '오늘의 주제' })
  topic: boolean;

  @ApiProperty({ description: '그리는 중' })
  partnerDrawing: boolean;

  @ApiProperty({ description: '펫' })
  pet: boolean;

  @ApiProperty({ description: '기념일' })
  anniversary: boolean;

  @ApiProperty({ description: '커플 연결' })
  coupleEvents: boolean;

  static from(pref: NotificationPref): NotificationPrefsDto {
    return {
      drawing: pref.drawing,
      chat: pref.chat,
      topic: pref.topic,
      partnerDrawing: pref.partnerDrawing,
      pet: pref.pet,
      anniversary: pref.anniversary,
      coupleEvents: pref.coupleEvents,
    };
  }
}

export class UpdateNotificationPrefsDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() drawing?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() chat?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() topic?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() partnerDrawing?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() pet?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() anniversary?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() coupleEvents?: boolean;
}
