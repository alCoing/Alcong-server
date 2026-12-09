import { Injectable } from '@nestjs/common';
import { Mood } from '@prisma/client';
import { CoupleContext } from '../../common/decorators/current-couple.decorator';
import { Clock } from '../../common/time/clock';
import { localDateToDb, toLocalDate } from '../../common/time/local-date';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { MoodDto, MoodUpdatedEvent, TodayMoodsDto } from './dto/mood.dto';

/** 오늘 기분: 사용자별 하루 1개(수정 가능), 커플 시간대 기준 */
@Injectable()
export class MoodsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly realtime: RealtimeService,
  ) {}

  async setToday(couple: CoupleContext, mood: Mood): Promise<MoodDto> {
    const date = toLocalDate(this.clock.now(), couple.timezone);
    const localDate = localDateToDb(date);
    const entry = await this.prisma.moodEntry.upsert({
      where: { userId_localDate: { userId: couple.userId, localDate } },
      create: { userId: couple.userId, localDate, mood },
      update: { mood },
    });

    // 상대와 내 다른 기기 모두에게 바로 보여준다
    const event: MoodUpdatedEvent = { userId: couple.userId, mood, date };
    this.realtime.emitToCouple(couple.coupleId, 'mood:updated', event);

    return { date, mood: entry.mood, updatedAt: entry.updatedAt.toISOString() };
  }

  async today(couple: CoupleContext): Promise<TodayMoodsDto> {
    const localDate = localDateToDb(toLocalDate(this.clock.now(), couple.timezone));
    const entries = await this.prisma.moodEntry.findMany({
      where: { localDate, userId: { in: [couple.userId, couple.partnerId] } },
    });
    const of = (userId: string) => entries.find((e) => e.userId === userId)?.mood ?? null;
    return { me: of(couple.userId), partner: of(couple.partnerId) };
  }
}
