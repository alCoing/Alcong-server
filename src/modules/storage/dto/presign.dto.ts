import { ApiProperty } from '@nestjs/swagger';
import { UploadPurpose } from '@prisma/client';
import { IsEnum, IsString, MaxLength } from 'class-validator';

export class PresignDto {
  @ApiProperty({ enum: UploadPurpose, example: UploadPurpose.DRAWING })
  @IsEnum(UploadPurpose)
  purpose: UploadPurpose;

  @ApiProperty({
    example: 'image/png',
    description:
      'DRAWING/DRAWING_MONO: image/png, STROKES: application/json, 사진: image/png|jpeg|webp|heic',
  })
  @IsString()
  @MaxLength(100)
  contentType: string;
}

export class PresignResponseDto {
  @ApiProperty({ example: 'couples/1b2c.../drawings/7f3a....png' })
  key: string;

  @ApiProperty({ description: 'PUT 으로 업로드 (Content-Type 헤더 일치 필요)' })
  uploadUrl: string;

  @ApiProperty()
  expiresAt: Date;
}
