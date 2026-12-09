import { Injectable } from '@nestjs/common';
import { PetDailyAction, Prisma } from '@prisma/client';
import { LocalDate, localDateToDb } from '../../common/time/local-date';
import { PrismaService } from '../../prisma/prisma.service';

type Tx = Prisma.TransactionClient;

/**
 * 커플별 하루 집계 행(PetDailyAction). 경험치·행동 제한 갱신은 이 행을 먼저 잠근 뒤 펫 행을 잠근다
 * (모든 트랜잭션이 같은 순서로 잠가 교착 상태를 피한다).
 */
@Injectable()
export class DailyActionsService {
  constructor(private readonly prisma: PrismaService) {}

  async lock(tx: Tx, coupleId: string, date: LocalDate): Promise<PetDailyAction> {
    const day = localDateToDb(date);
    await tx.$executeRaw`
      INSERT INTO "PetDailyAction" ("coupleId", "localDate") VALUES (${coupleId}, ${day})
      ON CONFLICT DO NOTHING`;
    const [row] = await tx.$queryRaw<PetDailyAction[]>`
      SELECT * FROM "PetDailyAction"
      WHERE "coupleId" = ${coupleId} AND "localDate" = ${day} FOR UPDATE`;
    return row;
  }

  async get(coupleId: string, date: LocalDate): Promise<PetDailyAction | null> {
    return this.prisma.petDailyAction.findUnique({
      where: { coupleId_localDate: { coupleId, localDate: localDateToDb(date) } },
    });
  }
}
