import { ApiProperty } from '@nestjs/swagger';
import { AnniversaryDto } from '../couples/dto/couple.dto';

export class WidgetPartnerDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '자기', description: '내가 정한 애칭 반영' })
  displayName: string;
}

export class WidgetActiveDateDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ description: '경과 시간은 위젯이 계산' })
  startedAt: Date;
}

export class WidgetLatestDateDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '2026-12-10' })
  localDate: string;

  @ApiProperty({ nullable: true, type: String, description: '대표 사진 썸네일 URL (짧은 만료)' })
  coverThumbUrl: string | null;

  @ApiProperty({ type: [String], example: ['어니언 성수', '성수 파스타'] })
  placeNames: string[];
}

/** 위젯이 한 번에 쓰는 요약 */
export class WidgetSnapshotDto {
  @ApiProperty({ description: '스냅샷 생성 시각' })
  generatedAt: Date;

  @ApiProperty({ nullable: true, type: Number, example: 97, description: 'D+N' })
  dayCount: number | null;

  @ApiProperty({ nullable: true, type: AnniversaryDto })
  nextAnniversary: AnniversaryDto | null;

  @ApiProperty({ type: WidgetPartnerDto })
  partner: WidgetPartnerDto;

  @ApiProperty({ nullable: true, type: WidgetActiveDateDto, description: '진행 중 데이트' })
  activeDate: WidgetActiveDateDto | null;

  @ApiProperty({ nullable: true, type: WidgetLatestDateDto, description: '가장 최근 끝난 데이트' })
  latestDate: WidgetLatestDateDto | null;
}
