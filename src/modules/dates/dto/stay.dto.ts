import { ApiProperty } from '@nestjs/swagger';
import { DateStay } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { DATE_CONFIG } from '../../../config/date';

export class StayDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 0, description: '시간순 번호 (0부터)' })
  seq: number;

  @ApiProperty({ example: 37.5445 })
  lat: number;

  @ApiProperty({ example: 127.0557 })
  lng: number;

  @ApiProperty()
  arrivedAt: Date;

  @ApiProperty()
  leftAt: Date;

  @ApiProperty({ example: 3600, description: '머문 시간(초)' })
  durationSec: number;

  @ApiProperty({
    nullable: true,
    type: String,
    example: '어니언 성수',
    description: '근처 장소 이름. 찾지 못했으면 null',
  })
  placeName: string | null;

  @ApiProperty({ nullable: true, type: String, example: '서울 성동구 아차산로9길 8' })
  address: string | null;

  @ApiProperty({ description: '사용자가 이름을 직접 바꿨는지' })
  nameEdited: boolean;

  static from(stay: DateStay): StayDto {
    return {
      id: stay.id,
      seq: stay.seq,
      lat: stay.lat,
      lng: stay.lng,
      arrivedAt: stay.arrivedAt,
      leftAt: stay.leftAt,
      durationSec: stay.durationSec,
      placeName: stay.placeName,
      address: stay.address,
      nameEdited: stay.nameEdited,
    };
  }
}

export class UpdateStayDto {
  @ApiProperty({ example: '우리 단골 카페', maxLength: DATE_CONFIG.stays.placeNameMaxLength })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(DATE_CONFIG.stays.placeNameMaxLength)
  placeName: string;
}
