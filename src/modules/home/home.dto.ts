import { ApiProperty } from '@nestjs/swagger';
import { LatestChatDto } from '../chat/dto/chat.dto';
import { AnniversaryDto } from '../couples/dto/couple.dto';
import { DrawingDto } from '../drawings/dto/drawing.dto';
import { TodayMoodsDto } from '../moods/dto/mood.dto';
import { PetDto } from '../pets/dto/pet.dto';
import { HomeTopicDto } from '../topics/dto/topic.dto';

export class HomeMeDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '민우' })
  name: string;

  @ApiProperty({ nullable: true, type: String })
  profileImageUrl: string | null;
}

export class HomePartnerDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '자기', description: '애칭 반영 표시 이름' })
  displayName: string;

  @ApiProperty({ nullable: true, type: String })
  profileImageUrl: string | null;
}

export class HomeDto {
  @ApiProperty({ example: '2026-12-10', description: '커플 시간대 오늘' })
  date: string;

  @ApiProperty({ type: HomeMeDto })
  me: HomeMeDto;

  @ApiProperty({ type: HomePartnerDto })
  partner: HomePartnerDto;

  @ApiProperty({ nullable: true, type: Number, example: 97, description: 'D+N' })
  dayCount: number | null;

  @ApiProperty({ example: 3, description: '연속 기록 🔥 N일' })
  streak: number;

  @ApiProperty({ nullable: true, type: AnniversaryDto })
  nextAnniversary: AnniversaryDto | null;

  @ApiProperty({ nullable: true, type: String, description: '우리 사진 URL' })
  couplePhotoUrl: string | null;

  @ApiProperty({
    nullable: true,
    type: DrawingDto,
    description: '"○○의 그림": 상대 최신 FREE 그림',
  })
  partnerLatestDrawing: DrawingDto | null;

  @ApiProperty({ type: PetDto, description: '펫 요약 + 오늘 행동 횟수' })
  pet: PetDto;

  @ApiProperty({ type: HomeTopicDto, description: '오늘의 주제 요약 + 남은 시간 (그림 없음)' })
  todayTopic: HomeTopicDto;

  @ApiProperty({ type: TodayMoodsDto, description: '오늘 기분 (나 · 아직 / 상대 기분)' })
  moods: TodayMoodsDto;

  @ApiProperty({
    nullable: true,
    type: LatestChatDto,
    description: '"○○와 채팅": 최근 메시지 1개 + 안 읽은 수 (대화 없으면 null)',
  })
  latestChat: LatestChatDto | null;
}
