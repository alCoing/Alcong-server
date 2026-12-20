import { ApiProperty } from '@nestjs/swagger';
import { AnniversaryDto } from '../couples/dto/couple.dto';

export class WidgetPartnerDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '자기', description: '내가 정한 애칭 반영' })
  displayName: string;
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
}
