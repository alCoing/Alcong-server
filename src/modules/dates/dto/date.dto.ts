import { ApiProperty } from '@nestjs/swagger';
import { DateSession, DateStatus, SummaryStatus } from '@prisma/client';
import { dbToLocalDate } from '../../../common/time/local-date';

/** 데이트 요약 (목록·소켓 이벤트·상세 공통 부분) */
export class DateDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: DateStatus })
  status: DateStatus;

  @ApiProperty({ example: '2026-12-10', description: '시작 시각의 커플 시간대 날짜' })
  localDate: string;

  @ApiProperty()
  startedAt: Date;

  @ApiProperty({ nullable: true, type: Date })
  endedAt: Date | null;

  @ApiProperty({ format: 'uuid' })
  startedById: string;

  @ApiProperty({
    nullable: true,
    type: String,
    format: 'uuid',
    description: '자동 종료면 null',
  })
  endedById: string | null;

  @ApiProperty({
    enum: SummaryStatus,
    description: '경로·머문 곳 요약 상태. 종료 후 PENDING → READY | FAILED',
  })
  summaryStatus: SummaryStatus;

  @ApiProperty({ nullable: true, type: Number, example: 5230, description: '총 이동 거리(m)' })
  distanceM: number | null;

  @ApiProperty({ nullable: true, type: Number, example: 14400, description: '총 시간(초)' })
  durationSec: number | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    example: 3600,
    description: '이동 시간(초) = 총 시간 − 머문 곳 체류 시간',
  })
  movingSec: number | null;

  static from(date: DateSession): DateDto {
    return {
      id: date.id,
      status: date.status,
      localDate: dbToLocalDate(date.localDate),
      startedAt: date.startedAt,
      endedAt: date.endedAt,
      startedById: date.startedById,
      endedById: date.endedById,
      summaryStatus: date.summaryStatus,
      distanceM: date.distanceM,
      durationSec: date.durationSec,
      movingSec: date.movingSec,
    };
  }
}

export class ActiveDateDto {
  @ApiProperty({ nullable: true, type: DateDto, description: '진행 중 데이트가 없으면 null' })
  date: DateDto | null;
}
