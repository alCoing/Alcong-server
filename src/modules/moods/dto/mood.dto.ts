import { ApiProperty } from '@nestjs/swagger';
import { Mood } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class SetMoodDto {
  @ApiProperty({ enum: Mood, example: Mood.GOOD })
  @IsEnum(Mood)
  mood: Mood;
}

export class MoodDto {
  @ApiProperty({ example: '2026-12-10', description: '커플 시간대 기준 날짜' })
  date: string;

  @ApiProperty({ enum: Mood, example: Mood.GOOD })
  mood: Mood;

  @ApiProperty({ format: 'date-time' })
  updatedAt: string;
}

/** 홈 "나 · 아직 / 상대 기분". 오늘 설정하지 않았으면 null */
export class TodayMoodsDto {
  @ApiProperty({ enum: Mood, nullable: true, example: null })
  me: Mood | null;

  @ApiProperty({ enum: Mood, nullable: true, example: Mood.FLUTTER })
  partner: Mood | null;
}

/** 소켓 mood:updated payload */
export interface MoodUpdatedEvent {
  userId: string;
  mood: Mood;
  date: string;
}
