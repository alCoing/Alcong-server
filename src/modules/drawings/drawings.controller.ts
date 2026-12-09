import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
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
import { DrawingsService } from './drawings.service';
import {
  CreateDrawingDto,
  DrawingDto,
  DrawingPageDto,
  ListDrawingsQueryDto,
} from './dto/drawing.dto';

@ApiTags('drawings')
@ApiBearerAuth()
@ApiErrors(ErrorCode.UNAUTHORIZED, ErrorCode.COUPLE_NOT_FOUND)
@UseGuards(CoupleMemberGuard)
@Controller('drawings')
export class DrawingsController {
  constructor(private readonly drawings: DrawingsService) {}

  @Post()
  @ApiOperation({
    summary: '그림 보내기 (FREE / LOCKSCREEN)',
    description:
      '상대에게 drawing:received 이벤트와 푸시(위젯 갱신 트리거). LOCKSCREEN 은 monoKey 필수.',
  })
  @ApiCreatedResponse({ type: DrawingDto })
  @ApiErrors(ErrorCode.VALIDATION_FAILED, ErrorCode.INVALID_UPLOAD_KEY)
  send(@CurrentCouple() couple: CoupleContext, @Body() dto: CreateDrawingDto): Promise<DrawingDto> {
    return this.drawings.send(couple, dto);
  }

  @Get()
  @ApiOperation({ summary: '그림 기록 (최신순, 커서)' })
  @ApiOkResponse({ type: DrawingPageDto })
  list(
    @CurrentCouple() couple: CoupleContext,
    @Query() query: ListDrawingsQueryDto,
  ): Promise<DrawingPageDto> {
    return this.drawings.list(couple, query);
  }

  @Get(':id')
  @ApiOperation({ summary: '그림 상세 (presigned URL)' })
  @ApiOkResponse({ type: DrawingDto })
  @ApiErrors(ErrorCode.DRAWING_NOT_FOUND)
  get(
    @CurrentCouple() couple: CoupleContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<DrawingDto> {
    return this.drawings.get(couple, id);
  }
}
