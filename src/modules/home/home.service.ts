import { Injectable } from '@nestjs/common';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { Clock } from '../../common/time/clock';
import { DateStatus } from '@prisma/client';
import { localDateToDb, monthRange, toLocalDate } from '../../common/time/local-date';
import { PrismaService } from '../../prisma/prisma.service';
import { ChatService } from '../chat/chat.service';
import { CouplesService } from '../couples/couples.service';
import { DateRecordsService } from '../dates/date-records.service';
import { DatesService } from '../dates/dates.service';
import { MoodsService } from '../moods/moods.service';
import { StorageUrls } from '../storage/storage-urls.service';
import { HomeDto } from './home.dto';

const HOME_RECENT_DATES = 3;

/** 홈 화면 한 번에 */
@Injectable()
export class HomeService {
  constructor(
    private readonly clock: Clock,
    private readonly couples: CouplesService,
    private readonly urls: StorageUrls,
    private readonly moods: MoodsService,
    private readonly chat: ChatService,
    private readonly prisma: PrismaService,
    private readonly dates: DatesService,
    private readonly records: DateRecordsService,
  ) {}

  async get(couple: CoupleContext): Promise<HomeDto> {
    const loaded = await this.couples.load(couple.coupleId);
    const today = toLocalDate(this.clock.now(), couple.timezone);
    const { from, until } = monthRange(today.slice(0, 7));
    const [info, moods, latestChat, activeDate, monthDateCount, recentDates] = await Promise.all([
      this.couples.toDto(loaded, couple.userId),
      this.moods.today(couple),
      this.chat.latest(couple),
      this.dates.active(couple),
      this.prisma.dateSession.count({
        where: {
          coupleId: couple.coupleId,
          localDate: { gte: localDateToDb(from), lt: localDateToDb(until) },
        },
      }),
      this.records.items(
        { coupleId: couple.coupleId, status: DateStatus.ENDED },
        HOME_RECENT_DATES,
      ),
    ]);
    const me = loaded.members.find((m) => m.userId === couple.userId)!.user;

    return {
      date: today,
      me: { id: me.id, name: me.name, profileImageUrl: await this.urls.get(me.profileImageKey) },
      partner: {
        id: info.partner.id,
        displayName: info.partner.displayName,
        profileImageUrl: info.partner.profileImageUrl,
      },
      dayCount: info.dayCount,
      nextAnniversary: info.nextAnniversary,
      couplePhotoUrl: info.photoUrl,
      moods,
      latestChat,
      activeDate,
      monthDateCount,
      recentDates,
    };
  }
}
