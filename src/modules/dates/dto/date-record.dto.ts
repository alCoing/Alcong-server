import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DateStatus, SummaryStatus } from '@prisma/client';
import { IsOptional, Matches } from 'class-validator';
import { CursorQueryDto } from '../../../common/pagination/cursor-page';
import { DateDto } from './date.dto';
import { PhotoDto } from './photo.dto';
import { StayDto } from './stay.dto';

export class ListDatesQueryDto extends CursorQueryDto {
  @ApiPropertyOptional({
    example: '2026-12',
    description: '커플 시간대 기준 데이트 날짜(localDate)의 월. 없으면 전체',
  })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'month must be YYYY-MM' })
  month?: string;
}

export class DateListItemDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: DateStatus })
  status: DateStatus;

  @ApiProperty({ example: '2026-12-10' })
  localDate: string;

  @ApiProperty()
  startedAt: Date;

  @ApiProperty({ nullable: true, type: Date })
  endedAt: Date | null;

  @ApiProperty({ enum: SummaryStatus })
  summaryStatus: SummaryStatus;

  @ApiProperty({ nullable: true, type: Number, example: 5230 })
  distanceM: number | null;

  @ApiProperty({ nullable: true, type: Number, example: 14400 })
  durationSec: number | null;

  @ApiProperty({ example: 12 })
  photoCount: number;

  @ApiProperty({
    nullable: true,
    type: String,
    description: '대표 사진 썸네일 URL (가장 먼저 찍은 사진)',
  })
  coverThumbUrl: string | null;

  @ApiProperty({
    type: [String],
    example: ['어니언 성수', '성수 파스타'],
    description: '머문 곳 이름 최대 3개 (시간순, 중복 제외)',
  })
  placeNames: string[];
}

export class DatePageDto {
  @ApiProperty({ type: [DateListItemDto] })
  items: DateListItemDto[];

  @ApiProperty({ nullable: true, type: String, description: '다음 페이지 커서. 없으면 null' })
  nextCursor: string | null;
}

export enum TimelineItemType {
  STAY = 'STAY',
  PHOTO = 'PHOTO',
}

export class TimelineItemDto {
  @ApiProperty({ enum: TimelineItemType })
  type: TimelineItemType;

  @ApiProperty({ format: 'uuid', description: 'stays[] 또는 photos[] 의 id' })
  id: string;

  @ApiProperty({ description: '머문 곳은 도착 시각, 사진은 촬영 시각' })
  at: Date;
}

export class DateDetailDto extends DateDto {
  @ApiProperty({
    type: 'array',
    items: { type: 'array', items: { type: 'number' } },
    example: [
      [37.5445, 127.0557],
      [37.5452, 127.0561],
    ],
    description: '단순화한 경로 [lat, lng] 목록. 요약 전에는 빈 배열',
  })
  route: number[][];

  @ApiProperty({ type: [StayDto], description: '머문 곳 (시간순)' })
  stays: StayDto[];

  @ApiProperty({ type: [PhotoDto], description: '사진 (촬영 시각순)' })
  photos: PhotoDto[];

  @ApiProperty({
    type: [TimelineItemDto],
    description: '머문 곳과 사진을 시간순으로 섞은 목록',
  })
  timeline: TimelineItemDto[];
}
