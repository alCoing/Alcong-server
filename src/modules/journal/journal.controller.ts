import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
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
import { ApiErrors } from '../../common/decorators/api-errors.decorator';
import { CoupleContext, CurrentCouple } from '../../common/decorators/current-couple.decorator';
import { ErrorCode } from '../../common/errors/error-code';
import { CoupleMemberGuard } from '../../common/guards/couple-member.guard';
import {
  AttachmentPlacementDto,
  CreateAttachmentDto,
  JournalAttachmentDto,
  JournalMonthDto,
  JournalMonthQueryDto,
  JournalNoteDto,
  JournalPageDto,
  PutJournalNoteDto,
  StickerListDto,
  UpdateJournalPageDto,
} from './dto/journal.dto';
import { JournalService } from './journal.service';

@ApiTags('journal')
@ApiBearerAuth()
@ApiErrors(ErrorCode.UNAUTHORIZED, ErrorCode.COUPLE_NOT_FOUND)
@UseGuards(CoupleMemberGuard)
@Controller('journal')
export class JournalController {
  constructor(private readonly journal: JournalService) {}

  @Get()
  @ApiOperation({
    summary: "월간 수첩 '우리들의 만남'",
    description: '그 달 데이트 수·총 거리·사진 수·표지 사진과 페이지 목록(날짜 오름차순).',
  })
  @ApiOkResponse({ type: JournalMonthDto })
  @ApiErrors(ErrorCode.VALIDATION_FAILED)
  month(
    @CurrentCouple() couple: CoupleContext,
    @Query() query: JournalMonthQueryDto,
  ): Promise<JournalMonthDto> {
    return this.journal.month(couple, query.month);
  }

  @Get('stickers')
  @ApiOperation({ summary: '스티커 코드 목록 (이미지는 앱 내장)' })
  @ApiOkResponse({ type: StickerListDto })
  stickers(): StickerListDto {
    return this.journal.stickers();
  }

  @Get(':dateId')
  @ApiOperation({ summary: '수첩 페이지', description: '데이트가 끝나야 페이지가 생깁니다.' })
  @ApiOkResponse({ type: JournalPageDto })
  @ApiErrors(ErrorCode.DATE_NOT_FOUND, ErrorCode.JOURNAL_NOT_FOUND)
  page(
    @CurrentCouple() couple: CoupleContext,
    @Param('dateId', ParseUUIDPipe) dateId: string,
  ): Promise<JournalPageDto> {
    return this.journal.page(couple, dateId);
  }

  @Patch(':dateId')
  @ApiOperation({
    summary: '제목·대표 사진·사진 배치 수정',
    description:
      '마지막으로 받은 version 을 함께 보냅니다. 그 사이 상대가 고쳤으면 409 JOURNAL_VERSION_CONFLICT ' +
      '(details.currentVersion). 성공하면 version +1, 상대에게 journal:updated(part: page).',
  })
  @ApiOkResponse({ type: JournalPageDto })
  @ApiErrors(
    ErrorCode.VALIDATION_FAILED,
    ErrorCode.DATE_NOT_FOUND,
    ErrorCode.JOURNAL_NOT_FOUND,
    ErrorCode.JOURNAL_INVALID_PHOTO,
    ErrorCode.JOURNAL_VERSION_CONFLICT,
  )
  updatePage(
    @CurrentCouple() couple: CoupleContext,
    @Param('dateId', ParseUUIDPipe) dateId: string,
    @Body() dto: UpdateJournalPageDto,
  ): Promise<JournalPageDto> {
    return this.journal.updatePage(couple, dateId, dto);
  }

  @Put(':dateId/note')
  @ApiOperation({
    summary: '내 한마디 쓰기',
    description:
      '사용자별로 따로 저장해 충돌이 없습니다. 상대에게 journal:updated + JOURNAL_UPDATED 푸시.',
  })
  @ApiOkResponse({ type: JournalNoteDto })
  @ApiErrors(ErrorCode.VALIDATION_FAILED, ErrorCode.DATE_NOT_FOUND, ErrorCode.JOURNAL_NOT_FOUND)
  putNote(
    @CurrentCouple() couple: CoupleContext,
    @Param('dateId', ParseUUIDPipe) dateId: string,
    @Body() dto: PutJournalNoteDto,
  ): Promise<JournalNoteDto> {
    return this.journal.putNote(couple, dateId, dto.text);
  }

  @Delete(':dateId/note')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '내 한마디 지우기' })
  @ApiNoContentResponse()
  @ApiErrors(ErrorCode.DATE_NOT_FOUND, ErrorCode.JOURNAL_NOT_FOUND)
  deleteNote(
    @CurrentCouple() couple: CoupleContext,
    @Param('dateId', ParseUUIDPipe) dateId: string,
  ): Promise<void> {
    return this.journal.deleteNote(couple, dateId);
  }

  @Post(':dateId/attachments')
  @ApiOperation({
    summary: '손그림·스티커 붙이기',
    description:
      'DRAWING 은 presign(purpose DRAWING) 키, STICKER 는 스티커 코드. 페이지당 최대 30개.',
  })
  @ApiCreatedResponse({ type: JournalAttachmentDto })
  @ApiErrors(
    ErrorCode.VALIDATION_FAILED,
    ErrorCode.DATE_NOT_FOUND,
    ErrorCode.JOURNAL_NOT_FOUND,
    ErrorCode.INVALID_UPLOAD_KEY,
    ErrorCode.JOURNAL_ATTACHMENT_LIMIT,
  )
  addAttachment(
    @CurrentCouple() couple: CoupleContext,
    @Param('dateId', ParseUUIDPipe) dateId: string,
    @Body() dto: CreateAttachmentDto,
  ): Promise<JournalAttachmentDto> {
    return this.journal.addAttachment(couple, dateId, dto);
  }

  @Patch(':dateId/attachments/:attachmentId')
  @ApiOperation({ summary: '꾸미기 배치 바꾸기 (보낸 값만)' })
  @ApiOkResponse({ type: JournalAttachmentDto })
  @ApiErrors(
    ErrorCode.VALIDATION_FAILED,
    ErrorCode.DATE_NOT_FOUND,
    ErrorCode.JOURNAL_NOT_FOUND,
    ErrorCode.JOURNAL_ATTACHMENT_NOT_FOUND,
  )
  moveAttachment(
    @CurrentCouple() couple: CoupleContext,
    @Param('dateId', ParseUUIDPipe) dateId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Body() dto: AttachmentPlacementDto,
  ): Promise<JournalAttachmentDto> {
    return this.journal.moveAttachment(couple, dateId, attachmentId, dto);
  }

  @Delete(':dateId/attachments/:attachmentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '꾸미기 삭제 (둘 중 누구나, 손그림 파일도 삭제)' })
  @ApiNoContentResponse()
  @ApiErrors(
    ErrorCode.DATE_NOT_FOUND,
    ErrorCode.JOURNAL_NOT_FOUND,
    ErrorCode.JOURNAL_ATTACHMENT_NOT_FOUND,
  )
  removeAttachment(
    @CurrentCouple() couple: CoupleContext,
    @Param('dateId', ParseUUIDPipe) dateId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
  ): Promise<void> {
    return this.journal.removeAttachment(couple, dateId, attachmentId);
  }
}
