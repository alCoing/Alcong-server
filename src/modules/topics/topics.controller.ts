import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrors } from '../../common/decorators/api-errors.decorator';
import { CoupleContext, CurrentCouple } from '../../common/decorators/current-couple.decorator';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { CoupleMemberGuard } from '../../common/guards/couple-member.guard';
import {
  HistoryDetailDto,
  HistoryMonthDto,
  HistoryQueryDto,
  SubmitEntryDto,
  TodayTopicDto,
  WeekDto,
} from './dto/topic.dto';
import { TopicsService } from './topics.service';

const LOCAL_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

@ApiTags('topics')
@ApiBearerAuth()
@ApiErrors(ErrorCode.UNAUTHORIZED, ErrorCode.COUPLE_NOT_FOUND)
@UseGuards(CoupleMemberGuard)
@Controller('topics')
export class TopicsController {
  constructor(private readonly topics: TopicsService) {}

  @Get('today')
  @ApiOperation({
    summary: '오늘의 주제',
    description: '상대 그림(partnerDrawing)은 둘 다 제출한 뒤에만 내려줍니다.',
  })
  @ApiOkResponse({ type: TodayTopicDto })
  today(@CurrentCouple() couple: CoupleContext): Promise<TodayTopicDto> {
    return this.topics.today(couple);
  }

  @Post('today/entries')
  @ApiOperation({
    summary: '오늘의 주제 제출 (1회, 수정 불가)',
    description:
      '상대에게 topic:partner_submitted({ submittedAt }) — 둘 다 제출하면 topic:revealed, 경험치, 연속 기록.',
  })
  @ApiCreatedResponse({ type: TodayTopicDto })
  @ApiErrors(
    ErrorCode.VALIDATION_FAILED,
    ErrorCode.INVALID_UPLOAD_KEY,
    ErrorCode.TOPIC_ALREADY_SUBMITTED,
    ErrorCode.TOPIC_CLOSED,
  )
  submit(
    @CurrentCouple() couple: CoupleContext,
    @Body() dto: SubmitEntryDto,
  ): Promise<TodayTopicDto> {
    return this.topics.submit(couple, dto);
  }

  @Get('week')
  @ApiOperation({ summary: '이번 주(월~일) 요일별 완료 상태' })
  @ApiOkResponse({ type: WeekDto })
  week(@CurrentCouple() couple: CoupleContext): Promise<WeekDto> {
    return this.topics.week(couple);
  }

  @Get('history')
  @ApiOperation({ summary: '월별 주제 기록 (날짜별 BOTH/ONE/NONE)' })
  @ApiOkResponse({ type: HistoryMonthDto })
  @ApiErrors(ErrorCode.VALIDATION_FAILED)
  history(
    @CurrentCouple() couple: CoupleContext,
    @Query() query: HistoryQueryDto,
  ): Promise<HistoryMonthDto> {
    return this.topics.historyMonth(couple, query.month);
  }

  @Get('history/:localDate')
  @ApiOperation({ summary: '날짜 상세 (주제 + 두 그림, 공개 규칙 적용)' })
  @ApiParam({ name: 'localDate', example: '2026-12-01' })
  @ApiOkResponse({ type: HistoryDetailDto })
  @ApiErrors(ErrorCode.VALIDATION_FAILED, ErrorCode.TOPIC_NOT_FOUND)
  historyDay(
    @CurrentCouple() couple: CoupleContext,
    @Param('localDate') localDate: string,
  ): Promise<HistoryDetailDto> {
    if (!LOCAL_DATE.test(localDate)) throw new AppException(ErrorCode.VALIDATION_FAILED);
    return this.topics.historyDay(couple, localDate);
  }
}
