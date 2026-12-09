import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Platform } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { COUPLE_CONFIG } from '../../../config/couple';

const LOCAL_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export class InviteCodeDto {
  @ApiProperty({ example: 'JWG6ST' })
  code: string;

  @ApiProperty()
  expiresAt: Date;
}

export class JoinCoupleDto {
  @ApiProperty({ example: 'JWG6ST', description: '6자리 대문자+숫자 (소문자는 대문자로 변환)' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Matches(/^[A-Z0-9]{6}$/, { message: 'code must be 6 uppercase letters or digits' })
  code: string;
}

export class PartnerDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '지연', description: '상대 프로필 이름' })
  name: string;

  @ApiProperty({ example: '자기', description: '내 화면에 보일 이름 (애칭 우선)' })
  displayName: string;

  @ApiProperty({ nullable: true, type: String })
  profileImageKey: string | null;

  @ApiProperty({ nullable: true, type: String, description: '프로필 이미지 presigned URL' })
  profileImageUrl: string | null;
}

export class AnniversaryDto {
  @ApiProperty({ enum: ['DAYS', 'YEARS'] })
  kind: 'DAYS' | 'YEARS';

  @ApiProperty({ example: 100, description: 'DAYS: 100, 200… / YEARS: 1, 2…' })
  value: number;

  @ApiProperty({ example: '2026-12-13' })
  date: string;

  @ApiProperty({ example: 3, description: '남은 일수 (당일 0)' })
  daysLeft: number;
}

export class CoupleDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: PartnerDto })
  partner: PartnerDto;

  @ApiProperty({ nullable: true, type: String, description: '내가 상대를 부르는 애칭' })
  nicknameForPartner: string | null;

  @ApiProperty({ nullable: true, type: String, example: '2026-09-05' })
  startedAt: string | null;

  @ApiProperty({ nullable: true, type: Number, example: 97, description: 'D+N' })
  dayCount: number | null;

  @ApiProperty({ nullable: true, type: AnniversaryDto })
  nextAnniversary: AnniversaryDto | null;

  @ApiProperty({ nullable: true, type: String, description: '우리 사진 키' })
  photoKey: string | null;

  @ApiProperty({ nullable: true, type: String, description: '우리 사진 presigned URL' })
  photoUrl: string | null;

  @ApiProperty({ example: 0, description: '연속 기록 일수' })
  streak: number;

  @ApiProperty({ example: 'Asia/Seoul' })
  timezone: string;

  @ApiProperty()
  createdAt: Date;
}

export class UpdateCoupleDto {
  @ApiPropertyOptional({ example: '2026-09-05', description: '사귄 날짜 (미래 불가)' })
  @IsOptional()
  @Matches(LOCAL_DATE, { message: 'startedAt must be YYYY-MM-DD' })
  startedAt?: string;

  @ApiPropertyOptional({ description: '업로드한 커플 사진 키' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  photoKey?: string;
}

export class UpdateCoupleMeDto {
  @ApiProperty({
    example: '자기',
    maxLength: COUPLE_CONFIG.nicknameMaxLength,
    description: '빈 문자열이면 상대 이름 사용',
  })
  @IsString()
  @MaxLength(COUPLE_CONFIG.nicknameMaxLength)
  nicknameForPartner: string;
}

export class PartnerDeviceDto {
  @ApiProperty({ enum: Platform })
  platform: Platform;

  @ApiProperty({ nullable: true, type: Number, example: 1179 })
  screenWidth: number | null;

  @ApiProperty({ nullable: true, type: Number, example: 2556 })
  screenHeight: number | null;
}

export class CoupleSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  partnerId: string;

  @ApiProperty({ example: '자기' })
  partnerDisplayName: string;

  @ApiProperty({ nullable: true, type: Number })
  dayCount: number | null;
}
