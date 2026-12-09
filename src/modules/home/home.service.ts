import { Injectable } from '@nestjs/common';
import { DrawingKind } from '@prisma/client';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { Clock } from '../../common/time/clock';
import { toLocalDate } from '../../common/time/local-date';
import { ChatService } from '../chat/chat.service';
import { CouplesService } from '../couples/couples.service';
import { DrawingsService } from '../drawings/drawings.service';
import { MoodsService } from '../moods/moods.service';
import { PetStateService } from '../pets/pet-state.service';
import { StorageUrls } from '../storage/storage-urls.service';
import { TopicsService } from '../topics/topics.service';
import { HomeDto } from './home.dto';

/** 홈 화면 한 번에 */
@Injectable()
export class HomeService {
  constructor(
    private readonly clock: Clock,
    private readonly couples: CouplesService,
    private readonly drawings: DrawingsService,
    private readonly urls: StorageUrls,
    private readonly petState: PetStateService,
    private readonly topics: TopicsService,
    private readonly moods: MoodsService,
    private readonly chat: ChatService,
  ) {}

  async get(couple: CoupleContext): Promise<HomeDto> {
    const loaded = await this.couples.load(couple.coupleId);
    const [info, partnerLatestDrawing, pet, todayTopic, moods, latestChat] = await Promise.all([
      this.couples.toDto(loaded, couple.userId),
      this.drawings.latestFromPartner(couple, DrawingKind.FREE),
      this.petState.view(couple.coupleId),
      this.topics.homeSummary(couple),
      this.moods.today(couple),
      this.chat.latest(couple),
    ]);
    const me = loaded.members.find((m) => m.userId === couple.userId)!.user;

    return {
      date: toLocalDate(this.clock.now(), couple.timezone),
      me: { id: me.id, name: me.name, profileImageUrl: await this.urls.get(me.profileImageKey) },
      partner: {
        id: info.partner.id,
        displayName: info.partner.displayName,
        profileImageUrl: info.partner.profileImageUrl,
      },
      dayCount: info.dayCount,
      streak: info.streak,
      nextAnniversary: info.nextAnniversary,
      couplePhotoUrl: info.photoUrl,
      partnerLatestDrawing,
      pet,
      todayTopic,
      moods,
      latestChat,
    };
  }
}
