import { Injectable } from '@nestjs/common';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { Clock } from '../../common/time/clock';
import { DateStatus } from '@prisma/client';
import { CouplesService } from '../couples/couples.service';
import { DateRecordsService } from '../dates/date-records.service';
import { DatesService } from '../dates/dates.service';
import { WidgetSnapshotDto } from './widget.dto';

/** 위젯 스냅샷 (명세 §4.13) */
@Injectable()
export class WidgetsService {
  constructor(
    private readonly clock: Clock,
    private readonly couples: CouplesService,
    private readonly dates: DatesService,
    private readonly records: DateRecordsService,
  ) {}

  async snapshot(couple: CoupleContext): Promise<WidgetSnapshotDto> {
    const [info, active, [latest]] = await Promise.all([
      this.couples.load(couple.coupleId).then((c) => this.couples.toDto(c, couple.userId)),
      this.dates.active(couple),
      this.records.items({ coupleId: couple.coupleId, status: DateStatus.ENDED }, 1),
    ]);
    return {
      generatedAt: this.clock.now(),
      dayCount: info.dayCount,
      nextAnniversary: info.nextAnniversary,
      partner: { id: info.partner.id, displayName: info.partner.displayName },
      activeDate: active ? { id: active.id, startedAt: active.startedAt } : null,
      latestDate: latest
        ? {
            id: latest.id,
            localDate: latest.localDate,
            coverThumbUrl: latest.coverThumbUrl,
            placeNames: latest.placeNames,
          }
        : null,
    };
  }
}
