import { Injectable } from '@nestjs/common';
import { Pet, Prisma } from '@prisma/client';
import { Clock } from '../../common/time/clock';
import { LocalDate, localDateToDb, toLocalDate } from '../../common/time/local-date';
import { XP_CONFIG, XpKind } from '../../config/xp';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { DailyActionsService } from '../pets/daily-actions.service';
import { applyExp, stageFor } from '../pets/pet-math';
import { PetStateService } from '../pets/pet-state.service';

export interface GrantInput {
  coupleId: string;
  kind: XpKind;
  /** 같은 (kind, refId, 날짜)는 한 번만 지급 */
  refId: string;
  /** 행동한 사람. 있으면 "둘 다 같은 날 활동" 판정에 쓴다 */
  userId?: string;
  /** 기본 수치 대신 지급할 양 (연속 보너스 등) */
  amount?: number;
}

/** 사람이 직접 한 행동 (둘 다 같은 날 활동 판정 대상) */
const ACTIVITY_KINDS = new Set<XpKind>([XpKind.DRAWING_SENT, XpKind.CHAT, XpKind.FEED, XpKind.PET]);

/**
 * 커플 공용 경험치 엔진.
 * - 멱등: XpEvent (coupleId, kind, refId, localDate) 유니크
 * - 하루 상한 150, 채팅 하루 5회 (커플 시간대)
 * - 하루 집계 행 → 펫 행 순서로 잠가 동시 지급에도 상한을 넘지 않는다
 */
@Injectable()
export class XpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly daily: DailyActionsService,
    private readonly petState: PetStateService,
    private readonly realtime: RealtimeService,
  ) {}

  /** 지급한 양을 돌려준다 (이미 지급했거나 상한이면 0) */
  async grant(input: GrantInput): Promise<number> {
    const couple = await this.prisma.couple.findUnique({
      where: { id: input.coupleId },
      select: { timezone: true, status: true },
    });
    if (!couple || couple.status !== 'ACTIVE') return 0;
    const date = toLocalDate(this.clock.now(), couple.timezone);

    const result = await this.prisma.$transaction((tx) => this.apply(tx, input, date));
    if (result.amount > 0) {
      this.realtime.emitToCouple(input.coupleId, 'xp:gained', {
        kind: input.kind,
        amount: result.amount,
        todayTotal: result.todayTotal,
      });
      await this.petState.publish(input.coupleId);
    }

    if (result.amount > 0 && input.userId && ACTIVITY_KINDS.has(input.kind)) {
      await this.grantBothActive(input.coupleId, input.userId, date);
    }
    return result.amount;
  }

  /** 오늘 상대도 활동했으면 하루 1회 보너스 */
  private async grantBothActive(coupleId: string, userId: string, date: LocalDate): Promise<void> {
    const partnerActive = await this.prisma.xpEvent.count({
      where: {
        coupleId,
        localDate: localDateToDb(date),
        userId: { not: userId },
        kind: { in: [...ACTIVITY_KINDS] },
      },
    });
    if (partnerActive > 0) {
      await this.grant({ coupleId, kind: XpKind.BOTH_ACTIVE, refId: date });
    }
  }

  private async apply(
    tx: Prisma.TransactionClient,
    input: GrantInput,
    date: LocalDate,
  ): Promise<{ amount: number; todayTotal: number }> {
    const day = await this.daily.lock(tx, input.coupleId, date);
    const localDate = localDateToDb(date);

    const already = await tx.xpEvent.findUnique({
      where: {
        coupleId_kind_refId_localDate: {
          coupleId: input.coupleId,
          kind: input.kind,
          refId: input.refId,
          localDate,
        },
      },
    });
    if (already) return { amount: 0, todayTotal: day.xpEarned };
    if (input.kind === XpKind.CHAT && day.chatXpCount >= XP_CONFIG.chatDailyLimit) {
      return { amount: 0, todayTotal: day.xpEarned };
    }

    const base = input.amount ?? XP_CONFIG.amounts[input.kind];
    const amount = Math.min(base, XP_CONFIG.dailyCap - day.xpEarned);
    if (amount <= 0) return { amount: 0, todayTotal: day.xpEarned };

    await tx.xpEvent.create({
      data: {
        coupleId: input.coupleId,
        userId: input.userId,
        kind: input.kind,
        refId: input.refId,
        localDate,
        amount,
        createdAt: this.clock.now(),
      },
    });
    await tx.petDailyAction.update({
      where: { coupleId_localDate: { coupleId: input.coupleId, localDate } },
      data: {
        xpEarned: { increment: amount },
        chatXpCount: input.kind === XpKind.CHAT ? { increment: 1 } : undefined,
      },
    });

    await this.petState.ensurePet(input.coupleId, tx);
    const [pet] = await tx.$queryRaw<Pet[]>`
      SELECT * FROM "Pet" WHERE "coupleId" = ${input.coupleId} FOR UPDATE`;
    const next = applyExp(pet.level, pet.exp, amount);
    await tx.pet.update({
      where: { id: pet.id },
      data: {
        level: next.level,
        exp: next.exp,
        stage: stageFor(pet.hatchedAt !== null, next.level),
      },
    });
    return { amount, todayTotal: day.xpEarned + amount };
  }
}
