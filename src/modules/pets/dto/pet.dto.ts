import { ApiProperty } from '@nestjs/swagger';
import { PetSpecies, PetStage } from '@prisma/client';
import { IsBoolean, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { PET_CONFIG } from '../../../config/pet';

export class PetTodayDto {
  @ApiProperty({ example: 0 })
  feeds: number;

  @ApiProperty({ example: 3 })
  feedLimit: number;

  @ApiProperty({ example: 0 })
  pets: number;

  @ApiProperty({ example: 5 })
  petLimit: number;

  @ApiProperty({ example: 0, description: '오늘 획득 경험치' })
  xpEarned: number;

  @ApiProperty({ example: 150 })
  xpCap: number;

  @ApiProperty({ example: 0 })
  chatXpCount: number;

  @ApiProperty({ example: 5 })
  chatXpLimit: number;
}

export class NextStageDto {
  @ApiProperty({ enum: PetStage, example: PetStage.ADULT })
  stage: PetStage;

  @ApiProperty({ example: 5, description: '이 레벨이 되면 다음 단계' })
  level: number;
}

export class PetDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: PetSpecies, nullable: true, description: '부화 전 null' })
  species: PetSpecies | null;

  @ApiProperty({ enum: PetStage })
  stage: PetStage;

  @ApiProperty({ nullable: true, type: String, example: '콩떡' })
  name: string | null;

  @ApiProperty({ example: 1 })
  level: number;

  @ApiProperty({ example: 0, description: '현재 레벨 안에서의 경험치' })
  exp: number;

  @ApiProperty({ example: 100 })
  expPerLevel: number;

  @ApiProperty({ example: 20, description: '배고픔 0~100 (조회 시점 계산)' })
  hunger: number;

  @ApiProperty({ example: 50, description: '애정도 0~100 (조회 시점 계산)' })
  affection: number;

  @ApiProperty({ nullable: true, type: Date })
  hatchedAt: Date | null;

  @ApiProperty({ type: PetTodayDto })
  today: PetTodayDto;

  @ApiProperty({ type: NextStageDto, nullable: true, description: '이미 어른이면 null' })
  nextStage: NextStageDto | null;
}

export class RenamePetDto {
  @ApiProperty({ example: '콩떡', maxLength: PET_CONFIG.nameMaxLength })
  @IsString()
  @IsNotEmpty()
  @MaxLength(PET_CONFIG.nameMaxLength)
  name: string;
}

export class RoomItemDto {
  @ApiProperty({ example: 'ROUND_RUG' })
  id: string;

  @ApiProperty({ example: '동그란 러그' })
  name: string;

  @ApiProperty({ example: 1 })
  unlockLevel: number;

  @ApiProperty()
  unlocked: boolean;

  @ApiProperty()
  placed: boolean;
}

export class FrameDrawingDto {
  @ApiProperty({ example: '2026-12-09' })
  localDate: string;

  @ApiProperty({ example: '바다' })
  topicTitle: string;

  @ApiProperty({ type: [String], description: '두 사람 그림 URL' })
  imageUrls: string[];
}

export class FramesDto {
  @ApiProperty({ example: 1, description: '레벨에 따른 액자 수' })
  count: number;

  @ApiProperty({ type: [FrameDrawingDto], description: '최근 둘 다 완료한 주제 (최신순)' })
  drawings: FrameDrawingDto[];
}

export class RoomDto {
  @ApiProperty({ type: [RoomItemDto] })
  items: RoomItemDto[];

  @ApiProperty({ type: FramesDto })
  frames: FramesDto;
}

export class PlaceItemDto {
  @ApiProperty()
  @IsBoolean()
  placed: boolean;
}

export class XpRuleDto {
  @ApiProperty({ example: 'TOPIC_BOTH' })
  kind: string;

  @ApiProperty({ example: '오늘의 주제 둘 다 완료' })
  label: string;

  @ApiProperty({ example: 30 })
  amount: number;

  @ApiProperty({ example: '하루 1회' })
  limit: string;
}

export class XpRulesDto {
  @ApiProperty({ example: 150 })
  dailyCap: number;

  @ApiProperty({ type: [XpRuleDto] })
  rules: XpRuleDto[];
}
