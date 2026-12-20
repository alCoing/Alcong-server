import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiErrors } from '../../common/decorators/api-errors.decorator';
import { CoupleContext, CurrentCouple } from '../../common/decorators/current-couple.decorator';
import { ErrorCode } from '../../common/errors/error-code';
import { CoupleMemberGuard } from '../../common/guards/couple-member.guard';
import { DatesService } from './dates.service';
import { ActiveDateDto, DateDto } from './dto/date.dto';
import { UploadLocationsDto, UploadLocationsResultDto } from './dto/location.dto';
import { StayDto, UpdateStayDto } from './dto/stay.dto';

@ApiTags('dates')
@ApiBearerAuth()
@ApiErrors(ErrorCode.UNAUTHORIZED, ErrorCode.COUPLE_NOT_FOUND)
@UseGuards(CoupleMemberGuard)
@Controller('dates')
export class DatesController {
  constructor(private readonly dates: DatesService) {}

  @Post()
  @ApiOperation({
    summary: '데이트 시작',
    description:
      '진행 중 데이트가 있으면 새로 만들지 않고 그 데이트를 돌려줍니다(200, 상대가 먼저 시작했으면 합류). ' +
      '새로 만들면 201, 커플 모두에게 date:started 이벤트, 상대에게 DATE_STARTED 푸시.',
  })
  @ApiCreatedResponse({ type: DateDto, description: '새 데이트' })
  @ApiOkResponse({ type: DateDto, description: '이미 진행 중인 데이트' })
  async start(
    @CurrentCouple() couple: CoupleContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<DateDto> {
    const { date, created } = await this.dates.start(couple);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return date;
  }

  @Get('active')
  @ApiOperation({ summary: '진행 중 데이트 (없으면 date: null)' })
  @ApiOkResponse({ type: ActiveDateDto })
  async active(@CurrentCouple() couple: CoupleContext): Promise<ActiveDateDto> {
    return { date: await this.dates.active(couple) };
  }

  @Post(':id/end')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '데이트 종료 (둘 중 누구나)',
    description: '이미 끝난 데이트면 그대로 돌려줍니다. 커플 모두에게 date:ended 이벤트.',
  })
  @ApiOkResponse({ type: DateDto })
  @ApiErrors(ErrorCode.DATE_NOT_FOUND)
  end(
    @CurrentCouple() couple: CoupleContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DateDto> {
    return this.dates.end(couple, id);
  }

  @Post(':id/locations')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '위치 포인트 배치 업로드',
    description:
      'clientPointId 로 멱등. 정확도가 나쁘거나 데이트 시간 밖인 포인트는 버리고 rejected 로 셉니다. ' +
      '종료 후 10분까지는 남은 포인트를 받습니다.',
  })
  @ApiOkResponse({ type: UploadLocationsResultDto })
  @ApiErrors(
    ErrorCode.VALIDATION_FAILED,
    ErrorCode.DATE_NOT_FOUND,
    ErrorCode.DATE_NOT_ACTIVE,
    ErrorCode.TOO_MANY_REQUESTS,
  )
  uploadLocations(
    @CurrentCouple() couple: CoupleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UploadLocationsDto,
  ): Promise<UploadLocationsResultDto> {
    return this.dates.uploadLocations(couple, id, dto);
  }

  @Patch(':id/stays/:stayId')
  @ApiOperation({
    summary: '머문 곳 이름 바꾸기',
    description: '직접 바꾼 이름은 요약을 다시 계산해도 유지됩니다.',
  })
  @ApiOkResponse({ type: StayDto })
  @ApiErrors(ErrorCode.DATE_NOT_FOUND, ErrorCode.DATE_STAY_NOT_FOUND, ErrorCode.VALIDATION_FAILED)
  updateStay(
    @CurrentCouple() couple: CoupleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('stayId', ParseUUIDPipe) stayId: string,
    @Body() dto: UpdateStayDto,
  ): Promise<StayDto> {
    return this.dates.updateStay(couple, id, stayId, dto);
  }
}
