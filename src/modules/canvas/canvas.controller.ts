import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrors } from '../../common/decorators/api-errors.decorator';
import { CoupleContext, CurrentCouple } from '../../common/decorators/current-couple.decorator';
import { ErrorCode } from '../../common/errors/error-code';
import { CoupleMemberGuard } from '../../common/guards/couple-member.guard';
import { DrawingDto } from '../drawings/dto/drawing.dto';
import { CanvasService } from './canvas.service';
import { CanvasSessionDto, SendCanvasDto } from './dto/canvas.dto';

@ApiTags('canvas')
@ApiBearerAuth()
@ApiErrors(ErrorCode.UNAUTHORIZED, ErrorCode.COUPLE_NOT_FOUND)
@UseGuards(CoupleMemberGuard)
@Controller('canvas/session')
export class CanvasController {
  constructor(private readonly canvas: CanvasService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '진행 중 같이 그리기 세션 가져오기 또는 만들기',
    description: '커플당 진행 중 세션은 1개. 실시간은 소켓 canvas:join 으로 입장.',
  })
  @ApiOkResponse({ type: CanvasSessionDto })
  session(@CurrentCouple() couple: CoupleContext): Promise<CanvasSessionDto> {
    return this.canvas.view(couple);
  }

  @Post('send')
  @ApiOperation({
    summary: '보내기: 결과 PNG 를 FREE 그림으로 저장하고 세션 종료',
    description:
      '상대에게 drawing:received + 푸시, 경험치 +10. 캔버스 방에 canvas:ended({ sessionId, drawingId }).',
  })
  @ApiCreatedResponse({ type: DrawingDto })
  @ApiErrors(
    ErrorCode.VALIDATION_FAILED,
    ErrorCode.INVALID_UPLOAD_KEY,
    ErrorCode.CANVAS_SESSION_NOT_FOUND,
  )
  send(@CurrentCouple() couple: CoupleContext, @Body() dto: SendCanvasDto): Promise<DrawingDto> {
    return this.canvas.send(couple, dto);
  }
}
