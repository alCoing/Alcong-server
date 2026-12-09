import { Injectable } from '@nestjs/common';
import { CoupleTopic, DrawingKind, Prisma, Topic, TopicEntry } from '@prisma/client';
import { DateTime } from 'luxon';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { Clock } from '../../common/time/clock';
import {
  addDays,
  dbToLocalDate,
  endOfLocalDay,
  LocalDate,
  localDateToDb,
  toLocalDate,
} from '../../common/time/local-date';
import { XP_CONFIG, XpKind } from '../../config/xp';
import { PrismaService } from '../../prisma/prisma.service';
import { DrawingsService } from '../drawings/drawings.service';
import { DrawingDto } from '../drawings/dto/drawing.dto';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { FrameDrawingDto } from '../pets/dto/pet.dto';
import { RealtimeService } from '../realtime/realtime.service';
import { XpService } from '../xp/xp.service';
import {
  HistoryDetailDto,
  HistoryMonthDto,
  HomeTopicDto,
  SubmitEntryDto,
  TodayTopicDto,
  WeekDto,
} from './dto/topic.dto';
import {
  dayStatus,
  effectiveStreak,
  isPartnerEntryVisible,
  nextStreak,
  viewerStatus,
} from './topic-rules';

type Tx = Prisma.TransactionClient;
type FullTopic = CoupleTopic & { topic: Topic; entries: TopicEntry[] };

@Injectable()
export class TopicsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly drawings: DrawingsService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
    private readonly xp: XpService,
  ) {}

  /**
   * 커플의 해당 날짜 주제를 보장한다. (coupleId, localDate) 유니크로 멱등.
   * 과거에 낸 주제는 다시 내지 않고, 풀이 소진되면 가장 오래전에 낸 주제를 재사용한다.
   */
  async ensureFor(coupleId: string, date: LocalDate): Promise<CoupleTopic> {
    const day = localDateToDb(date);
    const existing = await this.prisma.coupleTopic.findUnique({
      where: { coupleId_localDate: { coupleId, localDate: day } },
    });
    if (existing) return existing;

    const couple = await this.prisma.couple.findUniqueOrThrow({
      where: { id: coupleId },
      select: { timezone: true, streak: true, lastStreakDate: true },
    });
    const topicId = await this.pickTopic(coupleId);
    if (!topicId) throw new AppException(ErrorCode.TOPIC_NOT_FOUND);
    const deadlineAt = endOfLocalDay(date, couple.timezone);
    await this.prisma.$executeRaw`
      INSERT INTO "CoupleTopic" ("id", "coupleId", "topicId", "localDate", "deadlineAt", "createdAt")
      VALUES (gen_random_uuid(), ${coupleId}, ${topicId}, ${day}, ${deadlineAt}, ${this.clock.now()})
      ON CONFLICT ("coupleId", "localDate") DO NOTHING`;

    // 전날 마감 처리: 연속 기록이 끊겼으면 0 으로
    const last = couple.lastStreakDate ? dbToLocalDate(couple.lastStreakDate) : null;
    if (couple.streak > 0 && effectiveStreak(last, couple.streak, date) === 0) {
      await this.prisma.couple.update({ where: { id: coupleId }, data: { streak: 0 } });
    }

    return this.prisma.coupleTopic.findUniqueOrThrow({
      where: { coupleId_localDate: { coupleId, localDate: day } },
    });
  }

  async today(couple: CoupleContext): Promise<TodayTopicDto> {
    const ct = await this.ensureToday(couple);
    return this.todayView(couple, await this.load(ct.id));
  }

  /** 제출 1회, 수정 불가. 둘 다 제출하면 공개 처리 */
  async submit(couple: CoupleContext, dto: SubmitEntryDto): Promise<TodayTopicDto> {
    const ct = await this.ensureToday(couple);
    const now = this.clock.now();

    const outcome = await this.prisma
      .$transaction(async (tx) => {
        // 두 사람이 거의 동시에 제출해도 공개 처리는 한 번만
        const [locked] = await tx.$queryRaw<CoupleTopic[]>`
          SELECT * FROM "CoupleTopic" WHERE "id" = ${ct.id} FOR UPDATE`;
        if (now >= locked.deadlineAt) throw new AppException(ErrorCode.TOPIC_CLOSED);
        const mine = await tx.topicEntry.findUnique({
          where: { coupleTopicId_userId: { coupleTopicId: ct.id, userId: couple.userId } },
        });
        if (mine) throw new AppException(ErrorCode.TOPIC_ALREADY_SUBMITTED);

        const drawing = await this.drawings.create(
          couple,
          { kind: DrawingKind.TOPIC, ...dto.drawing },
          tx,
        );
        const entry = await tx.topicEntry.create({
          data: {
            coupleTopicId: ct.id,
            userId: couple.userId,
            drawingId: drawing.id,
            submittedAt: now,
          },
        });
        await tx.drawing.update({ where: { id: drawing.id }, data: { topicEntryId: entry.id } });

        const count = await tx.topicEntry.count({ where: { coupleTopicId: ct.id } });
        if (count < 2 || locked.revealedAt) return { revealed: false, submittedAt: now, streak: 0 };
        await tx.coupleTopic.update({ where: { id: ct.id }, data: { revealedAt: now } });
        const streak = await this.advanceStreak(
          tx,
          couple.coupleId,
          dbToLocalDate(locked.localDate),
        );
        return { revealed: true, submittedAt: now, streak };
      })
      .catch((e: unknown) => {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          throw new AppException(ErrorCode.TOPIC_ALREADY_SUBMITTED);
        }
        throw e;
      });

    if (outcome.revealed) await this.onRevealed(couple, ct.id, outcome.streak);
    else await this.onPartnerSubmitted(couple, outcome.submittedAt);

    return this.todayView(couple, await this.load(ct.id));
  }

  async week(couple: CoupleContext): Promise<WeekDto> {
    const today = toLocalDate(this.clock.now(), couple.timezone);
    const monday = DateTime.fromISO(today, { zone: 'UTC' }).startOf('week').toISODate()!;
    const dates = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
    const topics = await this.prisma.coupleTopic.findMany({
      where: {
        coupleId: couple.coupleId,
        localDate: { gte: localDateToDb(dates[0]), lte: localDateToDb(dates[6]) },
      },
      include: { _count: { select: { entries: true } } },
    });
    const byDate = new Map(topics.map((t) => [dbToLocalDate(t.localDate), t._count.entries]));
    return {
      days: dates.map((date) => ({
        date,
        status: dayStatus(byDate.get(date) ?? 0),
        isToday: date === today,
      })),
    };
  }

  async historyMonth(couple: CoupleContext, month: string): Promise<HistoryMonthDto> {
    const start = `${month}-01`;
    const end = DateTime.fromISO(start, { zone: 'UTC' }).endOf('month').toISODate()!;
    const topics = await this.prisma.coupleTopic.findMany({
      where: {
        coupleId: couple.coupleId,
        localDate: { gte: localDateToDb(start), lte: localDateToDb(end) },
      },
      include: { topic: true, _count: { select: { entries: true } } },
      orderBy: { localDate: 'asc' },
    });
    return {
      days: topics.map((t) => ({
        date: dbToLocalDate(t.localDate),
        status: dayStatus(t._count.entries),
        topicTitle: t.topic.title,
      })),
    };
  }

  async historyDay(couple: CoupleContext, date: LocalDate): Promise<HistoryDetailDto> {
    const ct = await this.prisma.coupleTopic.findUnique({
      where: { coupleId_localDate: { coupleId: couple.coupleId, localDate: localDateToDb(date) } },
      include: { topic: true, entries: true },
    });
    if (!ct) throw new AppException(ErrorCode.TOPIC_NOT_FOUND);
    const now = this.clock.now();
    const mine = ct.entries.find((e) => e.userId === couple.userId);
    const partner = ct.entries.find((e) => e.userId === couple.partnerId);
    const partnerVisible = isPartnerEntryVisible(ct, now);

    const entry = async (userId: string, e: TopicEntry | undefined, visible: boolean) => ({
      userId,
      submitted: !!e,
      submittedAt: e?.submittedAt ?? null,
      drawing: e && visible ? await this.drawingOf(e) : null,
    });
    return {
      id: ct.id,
      localDate: date,
      title: ct.topic.title,
      type: ct.topic.type,
      status: viewerStatus(!!mine, !!partner, now >= ct.deadlineAt),
      entries: [
        await entry(couple.userId, mine, true),
        await entry(couple.partnerId, partner, partnerVisible),
      ],
    };
  }

  /** 홈·위젯용 요약 (그림 없음) */
  async homeSummary(couple: CoupleContext): Promise<HomeTopicDto> {
    const ct = await this.load((await this.ensureToday(couple)).id);
    const now = this.clock.now();
    const mine = ct.entries.some((e) => e.userId === couple.userId);
    const partner = ct.entries.some((e) => e.userId === couple.partnerId);
    return {
      title: ct.topic.title,
      status: viewerStatus(mine, partner, now >= ct.deadlineAt),
      deadlineAt: ct.deadlineAt,
      remainingSeconds: this.remaining(ct.deadlineAt),
      mySubmitted: mine,
      partnerSubmitted: partner,
    };
  }

  /** 펫 방 액자: 최근 둘 다 완료한 주제 */
  async recentFrames(coupleId: string, limit: number): Promise<FrameDrawingDto[]> {
    if (limit <= 0) return [];
    const topics = await this.prisma.coupleTopic.findMany({
      where: { coupleId, revealedAt: { not: null } },
      include: { topic: true, entries: true },
      orderBy: { localDate: 'desc' },
      take: limit,
    });
    return Promise.all(
      topics.map(async (t) => ({
        localDate: dbToLocalDate(t.localDate),
        topicTitle: t.topic.title,
        imageUrls: (await Promise.all(t.entries.map((e) => this.drawingOf(e)))).map(
          (d) => d.imageUrl,
        ),
      })),
    );
  }

  private async ensureToday(couple: CoupleContext): Promise<CoupleTopic> {
    return this.ensureFor(couple.coupleId, toLocalDate(this.clock.now(), couple.timezone));
  }

  private async todayView(couple: CoupleContext, ct: FullTopic): Promise<TodayTopicDto> {
    const now = this.clock.now();
    const mine = ct.entries.find((e) => e.userId === couple.userId);
    const partner = ct.entries.find((e) => e.userId === couple.partnerId);
    return {
      id: ct.id,
      localDate: dbToLocalDate(ct.localDate),
      title: ct.topic.title,
      type: ct.topic.type,
      deadlineAt: ct.deadlineAt,
      remainingSeconds: this.remaining(ct.deadlineAt),
      status: viewerStatus(!!mine, !!partner, now >= ct.deadlineAt),
      myEntry: mine ? { submittedAt: mine.submittedAt, drawing: await this.drawingOf(mine) } : null,
      partner: { submitted: !!partner, submittedAt: partner?.submittedAt ?? null },
      partnerDrawing:
        partner && isPartnerEntryVisible(ct, now) ? await this.drawingOf(partner) : null,
    };
  }

  private async onRevealed(couple: CoupleContext, coupleTopicId: string, streak: number) {
    const ct = await this.load(coupleTopicId);
    const drawings = await Promise.all(ct.entries.map((e) => this.drawingOf(e)));
    this.realtime.emitToCouple(couple.coupleId, 'topic:revealed', {
      coupleTopicId,
      localDate: dbToLocalDate(ct.localDate),
      drawings,
    });
    for (const recipientId of [couple.userId, couple.partnerId]) {
      await this.notifications.notify({
        recipientId,
        type: NotificationType.TOPIC_REVEALED,
        coupleId: couple.coupleId,
        data: { coupleTopicId },
      });
    }
    await this.xp.grant({
      coupleId: couple.coupleId,
      kind: XpKind.TOPIC_BOTH,
      refId: coupleTopicId,
    });
    await this.xp.grant({
      coupleId: couple.coupleId,
      kind: XpKind.STREAK_BONUS,
      refId: coupleTopicId,
      amount: streak * XP_CONFIG.amounts[XpKind.STREAK_BONUS],
    });
  }

  /** 상대에게는 제출 시각만 (그림 데이터 절대 포함 금지) */
  private async onPartnerSubmitted(couple: CoupleContext, submittedAt: Date) {
    this.realtime.emitToUser(couple.partnerId, 'topic:partner_submitted', { submittedAt });
    await this.notifications.notify({
      recipientId: couple.partnerId,
      type: NotificationType.TOPIC_PARTNER_SUBMITTED,
      coupleId: couple.coupleId,
    });
  }

  private async advanceStreak(tx: Tx, coupleId: string, date: LocalDate): Promise<number> {
    const couple = await tx.couple.findUniqueOrThrow({
      where: { id: coupleId },
      select: { streak: true, lastStreakDate: true },
    });
    const last = couple.lastStreakDate ? dbToLocalDate(couple.lastStreakDate) : null;
    const streak = nextStreak(last, couple.streak, date);
    await tx.couple.update({
      where: { id: coupleId },
      data: { streak, lastStreakDate: localDateToDb(date) },
    });
    return streak;
  }

  private async pickTopic(coupleId: string): Promise<string | null> {
    const [fresh] = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT t."id" FROM "Topic" t
      WHERE t."active" AND NOT EXISTS (
        SELECT 1 FROM "CoupleTopic" ct WHERE ct."coupleId" = ${coupleId} AND ct."topicId" = t."id"
      )
      ORDER BY random() LIMIT 1`;
    if (fresh) return fresh.id;
    const [oldest] = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT t."id" FROM "Topic" t
      JOIN "CoupleTopic" ct ON ct."topicId" = t."id" AND ct."coupleId" = ${coupleId}
      WHERE t."active"
      GROUP BY t."id"
      ORDER BY max(ct."localDate") ASC, t."id" ASC
      LIMIT 1`;
    return oldest?.id ?? null;
  }

  private load(id: string): Promise<FullTopic> {
    return this.prisma.coupleTopic.findUniqueOrThrow({
      where: { id },
      include: { topic: true, entries: { orderBy: { submittedAt: 'asc' } } },
    });
  }

  private async drawingOf(entry: TopicEntry): Promise<DrawingDto> {
    const drawing = await this.prisma.drawing.findUniqueOrThrow({ where: { id: entry.drawingId } });
    return this.drawings.toDto(drawing);
  }

  private remaining(deadlineAt: Date): number {
    return Math.max(0, Math.floor((deadlineAt.getTime() - this.clock.now().getTime()) / 1000));
  }
}
