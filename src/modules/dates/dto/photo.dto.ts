import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ImageStatus, PhotoLocationSource } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsDate,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { DATE_CONFIG } from '../../../config/date';

export class CreatePhotoDto {
  @ApiProperty({
    example: 'ED7AC36B-A150-4C38-BB8C-B6D696F4F2ED/L0/001',
    description:
      '기기 사진 보관함의 사진 ID. 같은 사람이 같은 ID 로 다시 올리면 기존 사진을 돌려줌',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(DATE_CONFIG.photos.clientAssetIdMaxLength)
  clientAssetId: string;

  @ApiProperty({ description: 'presign(purpose DATE_PHOTO)으로 받은 업로드 키' })
  @IsString()
  @IsNotEmpty()
  key: string;

  @ApiProperty({ description: '촬영 시각 (EXIF). 데이트 시작 30분 전 ~ 종료 30분 후' })
  @Type(() => Date)
  @IsDate()
  takenAt: Date;

  @ApiPropertyOptional({ example: 37.5445, description: 'EXIF 위도. lng 와 함께 보냄' })
  @ValidateIf((o: CreatePhotoDto) => o.lat !== undefined || o.lng !== undefined)
  @IsLatitude()
  lat?: number;

  @ApiPropertyOptional({ example: 127.0557, description: 'EXIF 경도. lat 와 함께 보냄' })
  @ValidateIf((o: CreatePhotoDto) => o.lat !== undefined || o.lng !== undefined)
  @IsLongitude()
  lng?: number;

  @ApiPropertyOptional({ example: 3024 })
  @IsOptional()
  @IsInt()
  @Min(1)
  width?: number;

  @ApiPropertyOptional({ example: 4032 })
  @IsOptional()
  @IsInt()
  @Min(1)
  height?: number;
}

export class PhotoDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  dateId: string;

  @ApiProperty({ format: 'uuid' })
  uploaderId: string;

  @ApiProperty()
  takenAt: Date;

  @ApiProperty({ nullable: true, type: Number, example: 37.5445 })
  lat: number | null;

  @ApiProperty({ nullable: true, type: Number, example: 127.0557 })
  lng: number | null;

  @ApiProperty({
    enum: PhotoLocationSource,
    description: 'EXIF: 사진 위치, ROUTE: 경로로 추정, NONE: 위치 없음',
  })
  locationSource: PhotoLocationSource;

  @ApiProperty({ nullable: true, type: Number })
  width: number | null;

  @ApiProperty({ nullable: true, type: Number })
  height: number | null;

  @ApiProperty({
    enum: ImageStatus,
    description: '썸네일·표시용 이미지 생성 상태. READY 전에는 URL 이 null',
  })
  imageStatus: ImageStatus;

  @ApiProperty({ nullable: true, type: String, description: '썸네일(긴 변 512px, EXIF 없음)' })
  thumbUrl: string | null;

  @ApiProperty({ nullable: true, type: String, description: '표시용(긴 변 1600px, EXIF 없음)' })
  displayUrl: string | null;
}
