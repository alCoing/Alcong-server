import { Injectable } from '@nestjs/common';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { Clock } from '../../common/time/clock';
import { CouplesService } from '../couples/couples.service';
import { WidgetSnapshotDto } from './widget.dto';

/** 위젯 스냅샷 (명세 §4.13) */
@Injectable()
export class WidgetsService {
  constructor(
    private readonly clock: Clock,
    private readonly couples: CouplesService,
  ) {}

  async snapshot(couple: CoupleContext): Promise<WidgetSnapshotDto> {
    const info = await this.couples.toDto(await this.couples.load(couple.coupleId), couple.userId);
    return {
      generatedAt: this.clock.now(),
      dayCount: info.dayCount,
      nextAnniversary: info.nextAnniversary,
      partner: { id: info.partner.id, displayName: info.partner.displayName },
    };
  }
}
