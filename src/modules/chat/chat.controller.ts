import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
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
import { ChatService } from './chat.service';
import {
  ListMessagesQueryDto,
  MarkReadDto,
  MessageDto,
  MessagePageDto,
  ReadStateDto,
  SendMessageDto,
} from './dto/chat.dto';

@ApiTags('chat')
@ApiBearerAuth()
@ApiErrors(ErrorCode.UNAUTHORIZED, ErrorCode.COUPLE_NOT_FOUND)
@UseGuards(CoupleMemberGuard)
@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get('messages')
  @ApiOperation({ summary: '과거 메시지 (최신 → 과거, 커서 기반)' })
  @ApiOkResponse({ type: MessagePageDto })
  @ApiErrors(ErrorCode.VALIDATION_FAILED, ErrorCode.MESSAGE_NOT_FOUND)
  list(
    @CurrentCouple() couple: CoupleContext,
    @Query() query: ListMessagesQueryDto,
  ): Promise<MessagePageDto> {
    return this.chat.list(couple, query);
  }

  @Post('messages')
  @ApiOperation({
    summary: '메시지 보내기 (소켓 chat:send 와 같은 로직, 오프라인 재전송용)',
    description:
      'clientMessageId 가 같으면 한 개만 저장하고 기존 메시지를 돌려줍니다. 둘 다에게 chat:message, 상대가 앱 밖이면 푸시.',
  })
  @ApiCreatedResponse({ type: MessageDto })
  @ApiErrors(
    ErrorCode.VALIDATION_FAILED,
    ErrorCode.INVALID_UPLOAD_KEY,
    ErrorCode.DRAWING_NOT_FOUND,
    ErrorCode.TOO_MANY_REQUESTS,
  )
  send(@CurrentCouple() couple: CoupleContext, @Body() dto: SendMessageDto): Promise<MessageDto> {
    return this.chat.send(couple, dto);
  }

  @Post('read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '읽음 처리',
    description: '앞으로만 움직입니다. 움직이면 커플에게 chat:read({ userId, lastReadMessageId }).',
  })
  @ApiOkResponse({ type: ReadStateDto })
  @ApiErrors(ErrorCode.VALIDATION_FAILED, ErrorCode.MESSAGE_NOT_FOUND)
  read(@CurrentCouple() couple: CoupleContext, @Body() dto: MarkReadDto): Promise<ReadStateDto> {
    return this.chat.markRead(couple, dto.lastReadMessageId);
  }
}
