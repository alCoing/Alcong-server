import { Injectable } from '@nestjs/common';
import { Pet, PetStage, Prisma } from '@prisma/client';
import { Clock } from '../../common/time/clock';
import { toLocalDate } from '../../common/time/local-date';
import { PET_CONFIG } from '../../config/pet';
import { XP_CONFIG } from '../../config/xp';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { DailyActionsService } from './daily-actions.service';
import { PetDto } from './dto/pet.dto';
import { currentStats } from './pet-math';

type Tx = Prisma.TransactionClient;

/** 펫 조회 모델과 pet:updated 이벤트 */
@Injectable()
export class PetStateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly daily: DailyActionsService,
    private readonly realtime: RealtimeService,
  ) {}

  /** 커플 연결 직후 알 상태로 생성 (이미 있으면 그대로) */
  async ensurePet(coupleId: string, tx: Tx = this.prisma): Promise<Pet> {
    return tx.pet.upsert({
      where: { coupleId },
      create: {
        coupleId,
        hunger: PET_CONFIG.hunger.initial,
        affection: PET_CONFIG.affection.initial,
        statsUpdatedAt: this.clock.now(),
      },
      update: {},
    });
  }

  async view(coupleId: string): Promise<PetDto> {
    const pet = await this.ensurePet(coupleId);
    const couple = await this.prisma.couple.findUniqueOrThrow({
      where: { id: coupleId },
      select: { timezone: true },
    });
    const now = this.clock.now();
    const today = await this.daily.get(coupleId, toLocalDate(now, couple.timezone));
    const stats = currentStats(pet, now);
    return {
      id: pet.id,
      species: pet.species,
      stage: pet.stage,
      name: pet.name,
      level: pet.level,
      exp: pet.exp,
      expPerLevel: PET_CONFIG.xpPerLevel,
      hunger: stats.hunger,
      affection: stats.affection,
      hatchedAt: pet.hatchedAt,
      today: {
        feeds: today?.feeds ?? 0,
        feedLimit: PET_CONFIG.daily.feeds,
        pets: today?.pets ?? 0,
        petLimit: PET_CONFIG.daily.pets,
        xpEarned: today?.xpEarned ?? 0,
        xpCap: XP_CONFIG.dailyCap,
        chatXpCount: today?.chatXpCount ?? 0,
        chatXpLimit: XP_CONFIG.chatDailyLimit,
      },
      nextStage:
        pet.stage === PetStage.ADULT
          ? null
          : { stage: PetStage.ADULT, level: PET_CONFIG.adultLevel },
    };
  }

  /** 둘 다에게 pet:updated */
  async publish(coupleId: string): Promise<PetDto> {
    const view = await this.view(coupleId);
    this.realtime.emitToCouple(coupleId, 'pet:updated', view);
    return view;
  }
}
