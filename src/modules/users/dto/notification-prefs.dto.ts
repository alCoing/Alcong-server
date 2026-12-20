import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationPref } from '@prisma/client';
import { IsBoolean, IsOptional } from 'class-validator';

export class NotificationPrefsDto {
  @ApiProperty({ description: '채팅' })
  chat: boolean;

  @ApiProperty({ description: '데이트 (시작, 기록 정리 완료)' })
  date: boolean;

  @ApiProperty({ description: '수첩 (상대가 한마디 남김)' })
  journal: boolean;

  @ApiProperty({ description: '기념일' })
  anniversary: boolean;

  @ApiProperty({ description: '커플 연결' })
  coupleEvents: boolean;

  static from(pref: NotificationPref): NotificationPrefsDto {
    return {
      chat: pref.chat,
      date: pref.date,
      journal: pref.journal,
      anniversary: pref.anniversary,
      coupleEvents: pref.coupleEvents,
    };
  }
}

export class UpdateNotificationPrefsDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() chat?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() date?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() journal?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() anniversary?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() coupleEvents?: boolean;
}
