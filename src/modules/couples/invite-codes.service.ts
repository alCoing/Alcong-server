import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InviteCode, Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { Clock } from '../../common/time/clock';
import { COUPLE_CONFIG } from '../../config/couple';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationType } from '../notifications/notification-types';
import { PetStateService } from '../pets/pet-state.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeService } from '../realtime/realtime.service';
import { CouplesService } from './couples.service';
import { CoupleDto, InviteCodeDto } from './dto/couple.dto';
import { InviteAttemptsService } from './invite-attempts.service';

const { length, alphabet, ttlHours } = COUPLE_CONFIG.inviteCode;
const MAX_GENERATE_TRIES = 5;

/** 시도 횟수에 포함하는 실패 (추측성 입력) */
const COUNTED_FAILURES = new Set([
  ErrorCode.CODE_NOT_FOUND,
  ErrorCode.CODE_EXPIRED,
  ErrorCode.CODE_OWN,
]);

export function generateInviteCode(): string {
  return Array.from({ length }, () => alphabet[randomInt(alphabet.length)]).join('');
}

@Injectable()
export class InviteCodesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly attempts: InviteAttemptsService,
    private readonly couples: CouplesService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
    private readonly petState: PetStateService,
  ) {}

  /** 새 코드 생성. 사용자당 활성 코드 1개(이전 코드 무효) */
  async create(userId: string): Promise<InviteCodeDto> {
    if (await this.couples.activeCoupleIdOf(userId)) {
      throw new AppException(ErrorCode.ALREADY_COUPLED);
    }
    const now = this.clock.now();
    const expiresAt = new Date(now.getTime() + ttlHours * 3_600_000);

    for (let i = 0; i < MAX_GENERATE_TRIES; i++) {
      try {
        const [, created] = await this.prisma.$transaction([
          this.prisma.inviteCode.deleteMany({ where: { creatorId: userId, usedAt: null } }),
          this.prisma.inviteCode.create({
            data: { code: generateInviteCode(), creatorId: userId, expiresAt, createdAt: now },
          }),
        ]);
        return { code: created.code, expiresAt: created.expiresAt };
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
      }
    }
    throw new AppException(ErrorCode.INTERNAL_ERROR);
  }

  async current(userId: string): Promise<InviteCodeDto> {
    const code = await this.prisma.inviteCode.findFirst({
      where: { creatorId: userId, usedAt: null, expiresAt: { gt: this.clock.now() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!code) throw new AppException(ErrorCode.NOT_FOUND);
    return { code: code.code, expiresAt: code.expiresAt };
  }

  /** 코드 입력 → 연결. 트랜잭션 + 행 잠금으로 동시 입력 경쟁을 막는다 */
  async join(userId: string, code: string): Promise<CoupleDto> {
    await this.attempts.assertNotLocked(userId);

    let result: { coupleId: string; creatorId: string };
    try {
      result = await this.connect(userId, code);
    } catch (e) {
      if (e instanceof AppException && COUNTED_FAILURES.has(e.code)) {
        const details = await this.attempts.recordFailure(userId);
        throw new AppException(e.code, { ...e.details, ...details });
      }
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new AppException(ErrorCode.ALREADY_COUPLED);
      }
      throw e;
    }
    await this.attempts.reset(userId);

    const couple = await this.couples.load(result.coupleId);
    this.realtime.joinCouple(result.coupleId, [userId, result.creatorId]);
    this.realtime.emitToUser(
      result.creatorId,
      'couple:connected',
      await this.couples.toDto(couple, result.creatorId),
    );
    await this.notifications.notify({
      recipientId: result.creatorId,
      type: NotificationType.COUPLE_CONNECTED,
      coupleId: result.coupleId,
    });
    return this.couples.toDto(couple, userId);
  }

  private async connect(
    userId: string,
    code: string,
  ): Promise<{ coupleId: string; creatorId: string }> {
    const now = this.clock.now();
    return this.prisma.$transaction(async (tx) => {
      const [invite] = await tx.$queryRaw<InviteCode[]>`
        SELECT * FROM "InviteCode" WHERE "code" = ${code} FOR UPDATE`;
      if (!invite) throw new AppException(ErrorCode.CODE_NOT_FOUND);
      if (invite.creatorId === userId) throw new AppException(ErrorCode.CODE_OWN);

      // 두 사용자 행을 정해진 순서로 잠가 서로의 코드를 동시에 입력해도 한쪽만 성공
      const ids = [userId, invite.creatorId].sort();
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "User" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`;
      if (locked.length < 2) throw new AppException(ErrorCode.CODE_NOT_FOUND);

      const coupled = await tx.coupleMember.count({
        where: { userId: { in: ids }, active: true },
      });
      if (coupled > 0 || invite.usedAt) throw new AppException(ErrorCode.ALREADY_COUPLED);
      if (invite.expiresAt <= now) throw new AppException(ErrorCode.CODE_EXPIRED);

      const couple = await tx.couple.create({
        data: {
          timezone: COUPLE_CONFIG.defaultTimezone,
          createdAt: now,
          members: {
            create: [
              { userId: invite.creatorId, joinedAt: now },
              { userId, joinedAt: now },
            ],
          },
        },
      });
      // 연결 직후 알 상태 펫 생성
      await this.petState.ensurePet(couple.id, tx);
      await tx.inviteCode.update({ where: { code }, data: { usedAt: now } });
      await tx.inviteCode.deleteMany({
        where: { creatorId: { in: ids }, usedAt: null },
      });
      return { coupleId: couple.id, creatorId: invite.creatorId };
    });
  }
}
