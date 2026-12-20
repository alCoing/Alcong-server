import { ApiProperty } from '@nestjs/swagger';
import { LatestChatDto } from '../chat/dto/chat.dto';
import { AnniversaryDto } from '../couples/dto/couple.dto';
import { DateListItemDto } from '../dates/dto/date-record.dto';
import { DateDto } from '../dates/dto/date.dto';
import { TodayMoodsDto } from '../moods/dto/mood.dto';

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

  @ApiProperty({ nullable: true, type: AnniversaryDto })
  nextAnniversary: AnniversaryDto | null;

  @ApiProperty({ nullable: true, type: String, description: '우리 사진 URL' })
  couplePhotoUrl: string | null;

  @ApiProperty({ type: TodayMoodsDto, description: '오늘 기분 (나 · 아직 / 상대 기분)' })
  moods: TodayMoodsDto;

  @ApiProperty({
    nullable: true,
    type: LatestChatDto,
    description: '"○○와 채팅": 최근 메시지 1개 + 안 읽은 수 (대화 없으면 null)',
  })
  latestChat: LatestChatDto | null;

  @ApiProperty({ nullable: true, type: DateDto, description: '진행 중 데이트 (없으면 null)' })
  activeDate: DateDto | null;

  @ApiProperty({ example: 3, description: '이번 달(커플 시간대) 데이트 수' })
  monthDateCount: number;

  @ApiProperty({
    type: [DateListItemDto],
    description: '최근 끝난 데이트 최대 3개 (대표 사진·장소 이름 포함)',
  })
  recentDates: DateListItemDto[];
}
