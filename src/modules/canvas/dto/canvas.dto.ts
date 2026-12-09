import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CANVAS_CONFIG } from '../../../config/canvas';
import { IsPoints } from './points.validator';

export type Point = [number, number, number];

/** 소켓 canvas:points (중계만) */
export class CanvasPointsPayload {
  @IsUUID()
  strokeId: string;

  @IsPoints(CANVAS_CONFIG.maxPointsPerBatch)
  points: Point[];

  @IsString()
  @MaxLength(CANVAS_CONFIG.maxColorLength)
  color: string;

  @IsNumber()
  @IsPositive()
  @Max(CANVAS_CONFIG.maxStrokeWidth)
  width: number;
}

/** 소켓 canvas:stroke_end (저장) */
export class CanvasStrokePayload extends CanvasPointsPayload {
  @IsPoints(CANVAS_CONFIG.maxPointsPerStroke)
  declare points: Point[];
}

export class CanvasUndoPayload {
  @IsUUID()
  strokeId: string;
}

export class CanvasCursorPayload {
  @IsNumber()
  x: number;

  @IsNumber()
  y: number;
}

export class StrokeDto {
  @ApiProperty({ format: 'uuid', description: '클라이언트 생성 ID' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  authorId: string;

  @ApiProperty({ example: '#FF6B9D' })
  color: string;

  @ApiProperty({ example: 4 })
  width: number;

  @ApiProperty({
    type: 'array',
    items: { type: 'array', items: { type: 'number' } },
    example: [
      [10, 10, 0],
      [20, 25, 16],
    ],
    description: '[x, y, t] 목록',
  })
  points: Point[];
}

export class CanvasSessionDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({
    type: [StrokeDto],
    description: '저장된 스트로크(실행 취소·지운 것 제외), 그린 순서',
  })
  strokes: StrokeDto[];
}

export class SendCanvasDto {
  @ApiProperty({ description: 'DRAWING 용도로 업로드한 결과 PNG 키' })
  @IsString()
  @MaxLength(512)
  imageKey: string;

  @ApiPropertyOptional({ description: 'STROKES 용도로 업로드한 스트로크 JSON 키' })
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
