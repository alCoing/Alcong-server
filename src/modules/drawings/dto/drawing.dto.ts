import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DrawingKind } from '@prisma/client';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { CursorQueryDto } from '../../../common/pagination/cursor-page';

export const SENDABLE_KINDS = [DrawingKind.FREE, DrawingKind.LOCKSCREEN] as const;
export type SendableKind = (typeof SENDABLE_KINDS)[number];

export class CreateDrawingDto {
  @ApiProperty({ enum: SENDABLE_KINDS, example: DrawingKind.FREE })
  @IsIn(SENDABLE_KINDS)
  kind: SendableKind;

  @ApiProperty({ description: 'DRAWING 용도로 업로드한 컬러 PNG 키' })
  @IsString()
  @MaxLength(512)
  imageKey: string;

  @ApiPropertyOptional({ description: 'LOCKSCREEN 필수: DRAWING_MONO 용도 흰색 단색 PNG 키' })
  @ValidateIf((o: CreateDrawingDto) => o.kind === DrawingKind.LOCKSCREEN || o.monoKey !== undefined)
  @IsString()
  @MaxLength(512)
  monoKey?: string;

  @ApiPropertyOptional({ description: 'STROKES 용도로 업로드한 스트로크 JSON 키' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  strokesKey?: string;

  @ApiProperty({ example: 1080 })
  @IsInt()
  @Min(1)
  @Max(10000)
  width: number;

  @ApiProperty({ example: 1080 })
  @IsInt()
  @Min(1)
  @Max(10000)
  height: number;
}

export class ListDrawingsQueryDto extends CursorQueryDto {
  @ApiPropertyOptional({ enum: ['partner', 'me'], description: '보낸 사람 필터' })
  @IsOptional()
  @IsIn(['partner', 'me'])
  from?: 'partner' | 'me';

  @ApiPropertyOptional({
    enum: [DrawingKind.FREE, DrawingKind.LOCKSCREEN],
    description: '없으면 FREE + LOCKSCREEN',
  })
  @IsOptional()
  @IsIn([DrawingKind.FREE, DrawingKind.LOCKSCREEN])
  kind?: 'FREE' | 'LOCKSCREEN';
}

export class DrawingDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: DrawingKind })
  kind: DrawingKind;

  @ApiProperty({ format: 'uuid' })
  authorId: string;

  @ApiProperty({ description: '컬러 PNG presigned URL' })
  imageUrl: string;

  @ApiProperty({ nullable: true, type: String, description: '잠금화면 흰색 단색 PNG URL' })
  monoUrl: string | null;

  @ApiProperty({ nullable: true, type: String, description: '스트로크 JSON URL' })
  strokesUrl: string | null;

  @ApiProperty({ nullable: true, type: Number })
  width: number | null;

  @ApiProperty({ nullable: true, type: Number })
  height: number | null;

  @ApiProperty()
  createdAt: Date;
}

export class DrawingPageDto {
  @ApiProperty({ type: [DrawingDto] })
  items: DrawingDto[];

  @ApiProperty({ nullable: true, type: String })
  nextCursor: string | null;
}
