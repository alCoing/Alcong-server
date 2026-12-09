import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TopicType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { DrawingDto } from '../../drawings/dto/drawing.dto';
import { DayStatus, TopicStatus } from '../topic-rules';

export class TopicDrawingInputDto {
  @ApiProperty({ description: 'DRAWING 용도 업로드 키' })
  @IsString()
  @MaxLength(512)
  imageKey: string;

  @ApiPropertyOptional({ description: 'STROKES 용도 업로드 키' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  strokesKey?: string;

  @ApiPropertyOptional({ example: 1080 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  width?: number;

  @ApiPropertyOptional({ example: 1080 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  height?: number;
}

export class SubmitEntryDto {
  @ApiProperty({ type: TopicDrawingInputDto })
  @ValidateNested()
  @Type(() => TopicDrawingInputDto)
  drawing: TopicDrawingInputDto;
}

export class MyEntryDto {
  @ApiProperty()
  submittedAt: Date;

  @ApiProperty({ type: DrawingDto })
  drawing: DrawingDto;
}

export class PartnerProgressDto {
  @ApiProperty()
  submitted: boolean;

  @ApiProperty({ nullable: true, type: Date })
  submittedAt: Date | null;
}

export class TodayTopicDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '2026-12-10' })
  localDate: string;

  @ApiProperty({ example: '바다' })
  title: string;

  @ApiProperty({ enum: TopicType })
  type: TopicType;

  @ApiProperty({ description: '마감 = 커플 시간대 다음 자정' })
  deadlineAt: Date;

  @ApiProperty({ example: 13380, description: '마감까지 남은 초' })
  remainingSeconds: number;

  @ApiProperty({ enum: TopicStatus })
  status: TopicStatus;

  @ApiProperty({ type: MyEntryDto, nullable: true })
  myEntry: MyEntryDto | null;

  @ApiProperty({ type: PartnerProgressDto, description: '상대 제출 여부·시각만 (그림 없음)' })
  partner: PartnerProgressDto;

  @ApiProperty({ type: DrawingDto, nullable: true, description: '둘 다 제출(BOTH)한 뒤에만' })
  partnerDrawing: DrawingDto | null;
}

export class WeekDayDto {
  @ApiProperty({ example: '2026-12-07' })
  date: string;

  @ApiProperty({ enum: DayStatus })
  status: DayStatus;

  @ApiProperty()
  isToday: boolean;
}

export class WeekDto {
  @ApiProperty({ type: [WeekDayDto], description: '월요일부터 일요일까지' })
  days: WeekDayDto[];
}

export class HistoryQueryDto {
  @ApiProperty({ example: '2026-12' })
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'month must be YYYY-MM' })
  month: string;
}

export class HistoryDayDto {
  @ApiProperty({ example: '2026-12-01' })
  date: string;

  @ApiProperty({ enum: DayStatus })
  status: DayStatus;

  @ApiProperty({ example: '바다' })
  topicTitle: string;
}

export class HistoryMonthDto {
  @ApiProperty({ type: [HistoryDayDto] })
  days: HistoryDayDto[];
}

export class HistoryEntryDto {
  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty()
  submitted: boolean;

  @ApiProperty({ nullable: true, type: Date })
  submittedAt: Date | null;

  @ApiProperty({ type: DrawingDto, nullable: true, description: '공개 전 상대 그림은 null' })
  drawing: DrawingDto | null;
}

export class HistoryDetailDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '2026-12-01' })
  localDate: string;

  @ApiProperty({ example: '바다' })
  title: string;

  @ApiProperty({ enum: TopicType })
  type: TopicType;

  @ApiProperty({ enum: TopicStatus })
  status: TopicStatus;

  @ApiProperty({ type: [HistoryEntryDto], description: '나, 상대 순' })
  entries: HistoryEntryDto[];
}

export class HomeTopicDto {
  @ApiProperty({ example: '바다' })
  title: string;

  @ApiProperty({ enum: TopicStatus })
  status: TopicStatus;

  @ApiProperty()
  deadlineAt: Date;

  @ApiProperty()
  remainingSeconds: number;

  @ApiProperty()
  mySubmitted: boolean;

  @ApiProperty()
  partnerSubmitted: boolean;
}
