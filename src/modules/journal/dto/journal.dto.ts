import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { JournalAttachmentKind } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { JOURNAL_CONFIG, STICKER_CODES, StickerCategory } from '../../../config/journal';
import { PhotoDto } from '../../dates/dto/photo.dto';
import { StayDto } from '../../dates/dto/stay.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class JournalMonthQueryDto {
  @ApiProperty({ example: '2026-12', description: '커플 시간대 기준 월' })
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'month must be YYYY-MM' })
  month: string;
}

export class JournalPageSummaryDto {
  @ApiProperty({ format: 'uuid' })
  dateId: string;

  @ApiProperty({ example: '2026-12-10' })
  localDate: string;

  @ApiProperty({ nullable: true, type: String, example: '성수에서 첫 겨울 데이트' })
  title: string | null;

  @ApiProperty({ nullable: true, type: String, description: '대표 사진 썸네일' })
  coverThumbUrl: string | null;

  @ApiProperty({ type: [String], example: ['어니언 성수', '성수 파스타'] })
  placeNames: string[];

  @ApiProperty({ example: 8 })
  photoCount: number;

  @ApiProperty({ example: 2, description: '한마디 수 (0~2)' })
  noteCount: number;
}

export class JournalMonthDto {
  @ApiProperty({ example: '2026-12' })
  month: string;

  @ApiProperty({ example: 4 })
  dateCount: number;

  @ApiProperty({ example: 18300, description: '그 달 데이트 총 거리(m)' })
  totalDistanceM: number;

  @ApiProperty({ example: 37 })
  photoCount: number;

  @ApiProperty({
    nullable: true,
    type: String,
    description: '표지 사진 (그 달 첫 페이지의 대표 사진 썸네일)',
  })
  coverThumbUrl: string | null;

  @ApiProperty({ type: [JournalPageSummaryDto], description: '날짜 오름차순' })
  pages: JournalPageSummaryDto[];
}

export class JournalNoteDto {
  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty({ example: '오늘 파스타 진짜 맛있었다' })
  text: string;

  @ApiProperty()
  updatedAt: Date;
}

export class JournalAttachmentDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: JournalAttachmentKind })
  kind: JournalAttachmentKind;

  @ApiProperty({ nullable: true, type: String, description: '손그림 이미지 URL (DRAWING)' })
  imageUrl: string | null;

  @ApiProperty({ nullable: true, type: String, example: 'mascot_love', description: 'STICKER' })
  sticker: string | null;

  @ApiProperty({ example: 0.42, description: '0~1 상대 좌표' })
  x: number;

  @ApiProperty({ example: 0.18 })
  y: number;

  @ApiProperty({ example: -12, description: '회전(도)' })
  rotation: number;

  @ApiProperty({ example: 1.2 })
  scale: number;

  @ApiProperty({ example: 3 })
  z: number;

  @ApiProperty({ format: 'uuid' })
  createdById: string;
}

export class JournalPageDto {
  @ApiProperty({ format: 'uuid' })
  dateId: string;

  @ApiProperty({ example: '2026-12-10' })
  localDate: string;

  @ApiProperty({ nullable: true, type: String })
  title: string | null;

  @ApiProperty({ example: 3, description: '낙관적 잠금 버전. PATCH 때 그대로 보냄' })
  version: number;

  @ApiProperty({
    nullable: true,
    type: String,
    format: 'uuid',
    description: '대표 사진. 정하지 않았으면 배치 첫 사진',
  })
  coverPhotoId: string | null;

  @ApiProperty({
    type: [PhotoDto],
    description: '배치 순서대로 (배치에 없는 사진은 촬영 시각순으로 뒤에)',
  })
  photos: PhotoDto[];

  @ApiProperty({ type: [StayDto], description: '머문 곳 (시간순)' })
  stays: StayDto[];

  @ApiProperty({ type: [JournalNoteDto] })
  notes: JournalNoteDto[];

  @ApiProperty({ type: [JournalAttachmentDto], description: 'z 오름차순' })
  attachments: JournalAttachmentDto[];

  @ApiProperty()
  updatedAt: Date;
}

export class UpdateJournalPageDto {
  @ApiProperty({ example: 3, description: '마지막으로 받은 version' })
  @IsInt()
  @Min(1)
  version: number;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: JOURNAL_CONFIG.titleMaxLength,
    description: '빈 문자열이나 null 이면 제목 지움',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(JOURNAL_CONFIG.titleMaxLength)
  title?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  @IsOptional()
  @IsUUID()
  coverPhotoId?: string | null;

  @ApiPropertyOptional({ type: [String], description: '사진 ID 순서' })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  photoOrder?: string[];
}

export class PutJournalNoteDto {
  @ApiProperty({ example: '오늘 파스타 진짜 맛있었다', maxLength: JOURNAL_CONFIG.noteMaxLength })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(JOURNAL_CONFIG.noteMaxLength)
  text: string;
}

/** 회전·크기·순서 (모두 선택) */
class AttachmentStyleDto {
  @ApiPropertyOptional({ example: -12, minimum: -360, maximum: 360 })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-360)
  @Max(360)
  rotation?: number;

  @ApiPropertyOptional({
    example: 1.2,
    minimum: JOURNAL_CONFIG.scaleMin,
    maximum: JOURNAL_CONFIG.scaleMax,
  })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(JOURNAL_CONFIG.scaleMin)
  @Max(JOURNAL_CONFIG.scaleMax)
  scale?: number;

  @ApiPropertyOptional({ example: 3, minimum: 0, maximum: 1000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  z?: number;
}

export class AttachmentPlacementDto extends AttachmentStyleDto {
  @ApiPropertyOptional({ example: 0.42, minimum: 0, maximum: 1 })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(1)
  x?: number;

  @ApiPropertyOptional({ example: 0.18, minimum: 0, maximum: 1 })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(1)
  y?: number;
}

export class CreateAttachmentDto extends AttachmentStyleDto {
  @ApiProperty({ enum: JournalAttachmentKind })
  @IsEnum(JournalAttachmentKind)
  kind: JournalAttachmentKind;

  @ApiPropertyOptional({ description: 'DRAWING: presign(purpose DRAWING, PNG)으로 받은 키' })
  @ValidateIf((o: CreateAttachmentDto) => o.kind === JournalAttachmentKind.DRAWING)
  @IsString()
  @IsNotEmpty()
  imageKey?: string;

  @ApiPropertyOptional({
    example: 'mascot_love',
    description: 'STICKER: GET /journal/stickers 의 code',
  })
  @ValidateIf((o: CreateAttachmentDto) => o.kind === JournalAttachmentKind.STICKER)
  @IsIn(STICKER_CODES)
  sticker?: string;

  @ApiProperty({ example: 0.5, minimum: 0, maximum: 1 })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(1)
  x: number;

  @ApiProperty({ example: 0.5, minimum: 0, maximum: 1 })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(1)
  y: number;
}

export class StickerDto {
  @ApiProperty({ example: 'mascot_love' })
  code: string;

  @ApiProperty({ enum: ['MASCOT', 'LOVE', 'DECO', 'PLACE'] })
  category: StickerCategory;
}

export class StickerListDto {
  @ApiProperty({ type: [StickerDto] })
  items: StickerDto[];
}
