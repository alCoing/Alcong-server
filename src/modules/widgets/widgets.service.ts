import { Injectable } from '@nestjs/common';
import { DrawingKind } from '@prisma/client';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { Clock } from '../../common/time/clock';
import { CouplesService } from '../couples/couples.service';
import { DrawingsService } from '../drawings/drawings.service';
import { PetStateService } from '../pets/pet-state.service';
import { TopicsService } from '../topics/topics.service';
import { WidgetSnapshotDto } from './widget.dto';

/** 위젯·잠금화면 스냅샷 (명세 §4.10) */
@Injectable()
export class WidgetsService {
  constructor(
    private readonly clock: Clock,
    private readonly couples: CouplesService,
    private readonly drawings: DrawingsService,
    private readonly petState: PetStateService,
    private readonly topics: TopicsService,
  ) {}

  async snapshot(couple: CoupleContext): Promise<WidgetSnapshotDto> {
    const loaded = await this.couples.load(couple.coupleId);
    const [info, free, lock, pet, topic] = await Promise.all([
      this.couples.toDto(loaded, couple.userId),
      this.drawings.latestFromPartner(couple, DrawingKind.FREE),
      this.drawings.latestFromPartner(couple, DrawingKind.LOCKSCREEN),
      this.petState.view(couple.coupleId),
      // 상대 그림은 동시 공개 규칙을 지키는 today() 결과만 쓴다
      this.topics.today(couple),
    ]);

    return {
      generatedAt: this.clock.now(),
      dayCount: info.dayCount,
      nextAnniversary: info.nextAnniversary,
      partner: { id: info.partner.id, displayName: info.partner.displayName },
      partnerDrawing: free
        ? { id: free.id, imageUrl: free.imageUrl, createdAt: free.createdAt }
        : null,
      partnerLockscreen: lock
        ? { id: lock.id, imageUrl: lock.imageUrl, monoUrl: lock.monoUrl, createdAt: lock.createdAt }
        : null,
      todayTopic: {
        title: topic.title,
        status: topic.status,
        mySubmitted: topic.myEntry !== null,
        partnerSubmitted: topic.partner.submitted,
        deadlineAt: topic.deadlineAt,
        partnerDrawingUrl: topic.partnerDrawing?.imageUrl ?? null,
      },
      pet: {
        name: pet.name,
        species: pet.species,
        stage: pet.stage,
        hunger: pet.hunger,
        affection: pet.affection,
      },
    };
  }
}
