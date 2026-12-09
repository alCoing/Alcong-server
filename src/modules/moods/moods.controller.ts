import { Body, Controller, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErrors } from '../../common/decorators/api-errors.decorator';
import { CoupleContext, CurrentCouple } from '../../common/decorators/current-couple.decorator';
import { ErrorCode } from '../../common/errors/error-code';
import { CoupleMemberGuard } from '../../common/guards/couple-member.guard';
import { MoodDto, SetMoodDto } from './dto/mood.dto';
import { MoodsService } from './moods.service';

@ApiTags('moods')
@ApiBearerAuth()
@ApiErrors(ErrorCode.UNAUTHORIZED, ErrorCode.COUPLE_NOT_FOUND)
@UseGuards(CoupleMemberGuard)
@Controller('moods')
export class MoodsController {
  constructor(private readonly moods: MoodsService) {}

  @Put('today')
  @ApiOperation({
    summary: '오늘 기분 설정 (같은 날 다시 보내면 수정)',
    description: '상대와 내 다른 기기에 mood:updated({ userId, mood, date }) 이벤트.',
  })
  @ApiOkResponse({ type: MoodDto })
  @ApiErrors(ErrorCode.VALIDATION_FAILED)
  setToday(@CurrentCouple() couple: CoupleContext, @Body() dto: SetMoodDto): Promise<MoodDto> {
    return this.moods.setToday(couple, dto.mood);
  }
}
