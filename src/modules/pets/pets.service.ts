import { Inject, Injectable } from '@nestjs/common';
import { Pet, PetStage, Prisma } from '@prisma/client';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { Clock } from '../../common/time/clock';
import { dbToLocalDate, LocalDate, localDateToDb, toLocalDate } from '../../common/time/local-date';
import { frameCount, PET_CONFIG } from '../../config/pet';
import { XP_CONFIG, XP_RULES, XpKind } from '../../config/xp';
import { PrismaService } from '../../prisma/prisma.service';
import { XpService } from '../xp/xp.service';
import { DailyActionsService } from './daily-actions.service';
import { FrameDrawingDto, PetDto, RoomDto, XpRulesDto } from './dto/pet.dto';
import { clampStat, currentStats, stageFor } from './pet-math';
import { PetStateService } from './pet-state.service';
import { SPECIES_STRATEGY, SpeciesStrategy } from './species/species-strategy';

type Tx = Prisma.TransactionClient;
type Action = 'feeds' | 'pets';

/** 최근 둘 다 완료한 주제 그림 (펫 방 액자). 주제 기능이 구현을 제공 */
export abstract class FrameSource {
  abstract recent(coupleId: string, limit: number): Promise<FrameDrawingDto[]>;
}

@Injectable()
export class PetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly daily: DailyActionsService,
    private readonly state: PetStateService,
    private readonly xp: XpService,
    @Inject(SPECIES_STRATEGY) private readonly species: SpeciesStrategy,
    private readonly frames: FrameSource,
  ) {}

  get(couple: CoupleContext): Promise<PetDto> {
    return this.state.view(couple.coupleId);
  }

  /** 부화: 둘 중 누구든 가능, 이때 종이 정해진다 */
  async hatch(couple: CoupleContext): Promise<PetDto> {
    const info = await this.prisma.couple.findUniqueOrThrow({
      where: { id: couple.coupleId },
      select: { startedAt: true },
    });
    if (!info.startedAt) throw new AppException(ErrorCode.COUPLE_INFO_REQUIRED);

    const pet = await this.state.ensurePet(couple.coupleId);
    const now = this.clock.now();
    const updated = await this.prisma.pet.updateMany({
      where: { id: pet.id, stage: PetStage.EGG },
      data: {
        species: this.species.assign({ startedAt: dbToLocalDate(info.startedAt) }),
        stage: stageFor(true, pet.level),
        hatchedAt: now,
        statsUpdatedAt: now,
      },
    });
    if (updated.count === 0) throw new AppException(ErrorCode.PET_ALREADY_HATCHED);
    return this.state.publish(couple.coupleId);
  }

  /** 이름: 한 명이 정하면 둘 다 반영 */
  async rename(couple: CoupleContext, name: string): Promise<PetDto> {
    const pet = await this.state.ensurePet(couple.coupleId);
    if (pet.stage === PetStage.EGG) throw new AppException(ErrorCode.PET_NOT_HATCHED);
    await this.prisma.pet.update({ where: { id: pet.id }, data: { name: name.trim() } });
    return this.state.publish(couple.coupleId);
  }

  /** 밥 주기: 하루 3회, 배고픔 −25 */
  feed(couple: CoupleContext): Promise<PetDto> {
    return this.act(couple, 'feeds', XpKind.FEED, (stats) => ({
      hunger: clampStat(stats.hunger + PET_CONFIG.hunger.feed),
      affection: stats.affection,
    }));
  }

  /** 쓰다듬기: 하루 5회, 애정도 +5 */
  pet(couple: CoupleContext): Promise<PetDto> {
    return this.act(couple, 'pets', XpKind.PET, (stats) => ({
      hunger: stats.hunger,
      affection: clampStat(stats.affection + PET_CONFIG.affection.pet),
    }));
  }

  async room(couple: CoupleContext): Promise<RoomDto> {
    const pet = await this.state.ensurePet(couple.coupleId);
    const [catalog, owned] = await Promise.all([
      this.prisma.roomItem.findMany({ orderBy: [{ unlockLevel: 'asc' }, { id: 'asc' }] }),
      this.prisma.coupleRoomItem.findMany({ where: { coupleId: couple.coupleId } }),
    ]);
    const placed = new Set(owned.filter((o) => o.placed).map((o) => o.itemId));
    const count = frameCount(pet.level);
    return {
      items: catalog.map((item) => ({
        id: item.id,
        name: item.name,
        unlockLevel: item.unlockLevel,
        unlocked: pet.level >= item.unlockLevel,
        placed: placed.has(item.id),
      })),
      frames: { count, drawings: await this.frames.recent(couple.coupleId, count) },
    };
  }

  async placeItem(couple: CoupleContext, itemId: string, placed: boolean): Promise<RoomDto> {
    const item = await this.prisma.roomItem.findUnique({ where: { id: itemId } });
    if (!item) throw new AppException(ErrorCode.ROOM_ITEM_NOT_FOUND);
    const pet = await this.state.ensurePet(couple.coupleId);
    if (pet.level < item.unlockLevel) {
      throw new AppException(ErrorCode.ROOM_ITEM_LOCKED, { unlockLevel: item.unlockLevel });
    }
    await this.prisma.coupleRoomItem.upsert({
      where: { coupleId_itemId: { coupleId: couple.coupleId, itemId } },
      create: { coupleId: couple.coupleId, itemId, placed },
      update: { placed },
    });
    return this.room(couple);
  }

  xpRules(): XpRulesDto {
    return { dailyCap: XP_CONFIG.dailyCap, rules: XP_RULES };
  }

  /** 커플 공용 하루 행동 제한을 원자적으로 늘리고 상태를 바꾼 뒤 경험치 지급 */
  private async act(
    couple: CoupleContext,
    action: Action,
    xpKind: XpKind,
    change: (stats: { hunger: number; affection: number }) => { hunger: number; affection: number },
  ): Promise<PetDto> {
    const now = this.clock.now();
    const date = toLocalDate(now, couple.timezone);
    const count = await this.prisma.$transaction(async (tx) => {
      const day = await this.daily.lock(tx, couple.coupleId, date);
      const pet = await this.lockPet(tx, couple.coupleId);
      if (pet.stage === PetStage.EGG) throw new AppException(ErrorCode.PET_NOT_HATCHED);

      const limit = PET_CONFIG.daily[action];
      if (day[action] >= limit) throw new AppException(ErrorCode.DAILY_LIMIT_REACHED, { limit });
      await this.increment(tx, couple.coupleId, date, action);

      const next = change(currentStats(pet, now));
      await tx.pet.update({ where: { id: pet.id }, data: { ...next, statsUpdatedAt: now } });
      return day[action] + 1;
    });

    await this.xp.grant({
      coupleId: couple.coupleId,
      kind: xpKind,
      refId: `${action}-${count}`,
      userId: couple.userId,
    });
    return this.state.publish(couple.coupleId);
  }

  private async lockPet(tx: Tx, coupleId: string): Promise<Pet> {
    await this.state.ensurePet(coupleId, tx);
    const [pet] = await tx.$queryRaw<Pet[]>`
      SELECT * FROM "Pet" WHERE "coupleId" = ${coupleId} FOR UPDATE`;
    return pet;
  }

  private async increment(tx: Tx, coupleId: string, date: LocalDate, action: Action) {
    await tx.petDailyAction.update({
      where: { coupleId_localDate: { coupleId, localDate: localDateToDb(date) } },
      data: { [action]: { increment: 1 } },
    });
  }
}
