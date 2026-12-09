import { Controller, Get, Header, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErrors } from '../../common/decorators/api-errors.decorator';
import { CoupleContext, CurrentCouple } from '../../common/decorators/current-couple.decorator';
import { ErrorCode } from '../../common/errors/error-code';
import { CoupleMemberGuard } from '../../common/guards/couple-member.guard';
import { WIDGET_CONFIG } from '../../config/widgets';
import { WidgetSnapshotDto } from './widget.dto';
import { WidgetsService } from './widgets.service';

@ApiTags('widgets')
@ApiBearerAuth()
@ApiErrors(ErrorCode.UNAUTHORIZED, ErrorCode.COUPLE_NOT_FOUND)
@UseGuards(CoupleMemberGuard)
@Controller('widgets')
export class WidgetsController {
  constructor(private readonly widgets: WidgetsService) {}

  @Get('snapshot')
  @Header('Cache-Control', `private, max-age=${WIDGET_CONFIG.cacheMaxAgeSeconds}`)
  @ApiOperation({
    summary: '위젯·잠금화면 스냅샷',
    description:
      'D+N·기념일, 상대 최신 그림/잠금화면 손글씨, 오늘의 주제(공개 후에만 상대 그림), 펫, 상대 애칭을 한 번에.',
  })
  @ApiOkResponse({ type: WidgetSnapshotDto })
  snapshot(@CurrentCouple() couple: CoupleContext): Promise<WidgetSnapshotDto> {
    return this.widgets.snapshot(couple);
  }
}
