import { ApiProperty } from '@nestjs/swagger';
import { PetSpecies, PetStage } from '@prisma/client';
import { AnniversaryDto } from '../couples/dto/couple.dto';
import { TopicStatus } from '../topics/topic-rules';

export class WidgetPartnerDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '자기', description: '내가 정한 애칭 반영' })
  displayName: string;
}

export class WidgetDrawingDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ description: '컬러 PNG presigned URL' })
  imageUrl: string;

  @ApiProperty()
  createdAt: Date;
}

export class WidgetLockscreenDto extends WidgetDrawingDto {
  @ApiProperty({ nullable: true, type: String, description: 'iOS 잠금화면용 흰색 단색 PNG URL' })
  monoUrl: string | null;
}

export class WidgetTopicDto {
  @ApiProperty({ example: '바다' })
  title: string;

  @ApiProperty({ enum: TopicStatus })
  status: TopicStatus;

  @ApiProperty()
  mySubmitted: boolean;

  @ApiProperty()
  partnerSubmitted: boolean;

  @ApiProperty({ description: '마감(커플 시간대 자정)' })
  deadlineAt: Date;

  @ApiProperty({
    nullable: true,
    type: String,
    description: '상대 그림 URL. 공개된 뒤에만(동시 공개 규칙)',
  })
  partnerDrawingUrl: string | null;
}

export class WidgetPetDto {
  @ApiProperty({ nullable: true, type: String, example: '콩떡' })
  name: string | null;

  @ApiProperty({ enum: PetSpecies, nullable: true })
  species: PetSpecies | null;

  @ApiProperty({ enum: PetStage })
  stage: PetStage;

  @ApiProperty({ example: 35, description: '"콩떡 배고픔 35%"' })
  hunger: number;

  @ApiProperty({ example: 50 })
  affection: number;
}

/** 위젯·잠금화면이 한 번에 쓰는 요약 */
export class WidgetSnapshotDto {
  @ApiProperty({ description: '스냅샷 생성 시각' })
  generatedAt: Date;

  @ApiProperty({ nullable: true, type: Number, example: 97, description: 'D+N' })
  dayCount: number | null;

  @ApiProperty({ nullable: true, type: AnniversaryDto })
  nextAnniversary: AnniversaryDto | null;

  @ApiProperty({ type: WidgetPartnerDto })
  partner: WidgetPartnerDto;

  @ApiProperty({
    nullable: true,
    type: WidgetDrawingDto,
    description: '상대가 보낸 최신 FREE 그림',
  })
  partnerDrawing: WidgetDrawingDto | null;

  @ApiProperty({
    nullable: true,
    type: WidgetLockscreenDto,
    description: '상대가 보낸 최신 LOCKSCREEN 손글씨',
  })
  partnerLockscreen: WidgetLockscreenDto | null;

  @ApiProperty({ type: WidgetTopicDto })
  todayTopic: WidgetTopicDto;

  @ApiProperty({ type: WidgetPetDto })
  pet: WidgetPetDto;
}
