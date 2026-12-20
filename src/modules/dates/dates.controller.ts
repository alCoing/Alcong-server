import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiErrors } from '../../common/decorators/api-errors.decorator';
import { CoupleContext, CurrentCouple } from '../../common/decorators/current-couple.decorator';
import { ErrorCode } from '../../common/errors/error-code';
import { CoupleMemberGuard } from '../../common/guards/couple-member.guard';
import { DateRecordsService } from './date-records.service';
import { DatesService } from './dates.service';
import { DateDetailDto, DatePageDto, ListDatesQueryDto } from './dto/date-record.dto';
import { CreatePhotoDto, PhotoDto } from './dto/photo.dto';
import { DatePhotosService } from './photos/date-photos.service';
import { ActiveDateDto, DateDto } from './dto/date.dto';
import { UploadLocationsDto, UploadLocationsResultDto } from './dto/location.dto';
import { StayDto, UpdateStayDto } from './dto/stay.dto';

@ApiTags('dates')
@ApiBearerAuth()
@ApiErrors(ErrorCode.UNAUTHORIZED, ErrorCode.COUPLE_NOT_FOUND)
@UseGuards(CoupleMemberGuard)
@Controller('dates')
export class DatesController {
  constructor(
    private readonly dates: DatesService,
    private readonly photos: DatePhotosService,
    private readonly records: DateRecordsService,
  ) {}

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

  @Post(':id/photos')
  @ApiOperation({
    summary: '데이트 사진 등록',
    description:
      'presign(purpose DATE_PHOTO) 으로 올린 사진을 데이트에 등록합니다. ' +
      '촬영 시각은 데이트 시작 30분 전 ~ 종료 30분 후. EXIF 위치가 없으면 경로로 추정합니다. ' +
      '같은 clientAssetId 를 다시 올리면 기존 사진을 200 으로 돌려줍니다. 상대에게 date:photos_added.',
  })
  @ApiCreatedResponse({ type: PhotoDto, description: '새로 등록' })
  @ApiOkResponse({ type: PhotoDto, description: '이미 등록된 사진' })
  @ApiErrors(
    ErrorCode.VALIDATION_FAILED,
    ErrorCode.DATE_NOT_FOUND,
    ErrorCode.INVALID_UPLOAD_KEY,
    ErrorCode.PHOTO_OUT_OF_DATE_RANGE,
    ErrorCode.TOO_MANY_REQUESTS,
  )
  async addPhoto(
    @CurrentCouple() couple: CoupleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePhotoDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PhotoDto> {
    const { photo, created } = await this.photos.create(couple, id, dto);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return photo;
  }

  @Delete(':id/photos/:photoId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '데이트 사진 삭제 (올린 사람만, 파일도 삭제)' })
  @ApiNoContentResponse()
  @ApiErrors(ErrorCode.DATE_NOT_FOUND, ErrorCode.DATE_PHOTO_NOT_FOUND, ErrorCode.FORBIDDEN)
  removePhoto(
    @CurrentCouple() couple: CoupleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('photoId', ParseUUIDPipe) photoId: string,
  ): Promise<void> {
    return this.photos.remove(couple, id, photoId);
  }

  @Get()
  @ApiOperation({
    summary: '데이트 기록 목록',
    description: '최신순 커서 페이지. month(YYYY-MM)는 커플 시간대 기준 데이트 날짜의 월입니다.',
  })
  @ApiOkResponse({ type: DatePageDto })
  @ApiErrors(ErrorCode.VALIDATION_FAILED, ErrorCode.DATE_NOT_FOUND)
  list(
    @CurrentCouple() couple: CoupleContext,
    @Query() query: ListDatesQueryDto,
  ): Promise<DatePageDto> {
    return this.records.list(couple, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: '데이트 상세 (지도 화면)',
    description:
      '요약, 경로, 머문 곳, 사진(썸네일·표시용 URL), 시간순 타임라인. ' +
      '요약 전(summaryStatus PENDING)에는 route·stays 가 빈 배열입니다.',
  })
  @ApiOkResponse({ type: DateDetailDto })
  @ApiErrors(ErrorCode.DATE_NOT_FOUND)
  detail(
    @CurrentCouple() couple: CoupleContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DateDetailDto> {
    return this.records.detail(couple, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: '데이트 삭제',
    description: '둘 중 누구나. 경로·머문 곳·사진과 파일까지 삭제하고 상대에게 date:deleted.',
  })
  @ApiNoContentResponse()
  @ApiErrors(ErrorCode.DATE_NOT_FOUND)
  remove(
    @CurrentCouple() couple: CoupleContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.records.remove(couple, id);
  }
}
