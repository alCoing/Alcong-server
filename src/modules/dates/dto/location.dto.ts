import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDate,
  IsNumber,
  IsOptional,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { DATE_CONFIG } from '../../../config/date';

export class LocationPointDto {
  @ApiProperty({ format: 'uuid', description: '클라이언트 생성 ID. 다시 올려도 한 번만 저장' })
  @IsUUID()
  clientPointId: string;

  @ApiProperty({ example: 37.5445 })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  lat: number;

  @ApiProperty({ example: 127.0557 })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  lng: number;

  @ApiProperty({ example: 12, description: '수평 정확도(m)' })
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  accuracy: number;

  @ApiPropertyOptional({ example: 1.2, description: '속도(m/s)' })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  speed?: number;

  @ApiProperty({ example: '2026-12-10T03:00:00.000Z', description: '기기에서 기록한 시각' })
  @Type(() => Date)
  @IsDate()
  recordedAt: Date;
}

export class UploadLocationsDto {
  @ApiProperty({ type: [LocationPointDto], maxItems: DATE_CONFIG.locations.batchMax })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(DATE_CONFIG.locations.batchMax)
  @ValidateNested({ each: true })
  @Type(() => LocationPointDto)
  points: LocationPointDto[];
}

export class UploadLocationsResultDto {
  @ApiProperty({ example: 120, description: '새로 저장한 포인트 수' })
  accepted: number;

  @ApiProperty({ example: 0, description: '이미 저장돼 있던 포인트 수 (재전송)' })
  duplicated: number;

  @ApiProperty({
    example: 3,
    description: '버린 포인트 수 (정확도 나쁨, 좌표 범위 밖, 데이트 시간 밖)',
  })
  rejected: number;
}
