import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErrors } from '../../common/decorators/api-errors.decorator';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { ErrorCode } from '../../common/errors/error-code';
import {
  ListNotificationsQueryDto,
  MarkNotificationsReadDto,
  NotificationPageDto,
  UnreadCountDto,
} from './dto/notification.dto';
import { NotificationsService } from './notifications.service';

/** 앱 내 알림 목록. 커플이 없어도(연결 해제 후) 볼 수 있다 */
@ApiTags('notifications')
@ApiBearerAuth()
@ApiErrors(ErrorCode.UNAUTHORIZED)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({
    summary: '알림 목록 (최신순, 커서 기반)',
    description: '채팅·"그리는 중" 알림은 푸시만 보내고 목록에 남기지 않습니다.',
  })
  @ApiOkResponse({ type: NotificationPageDto })
  @ApiErrors(ErrorCode.VALIDATION_FAILED)
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListNotificationsQueryDto,
  ): Promise<NotificationPageDto> {
    return this.notifications.list(user.userId, query);
  }

  @Post('read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '읽음 처리', description: '`ids` 가 없으면 전체 읽음.' })
  @ApiOkResponse({ type: UnreadCountDto })
  @ApiErrors(ErrorCode.VALIDATION_FAILED)
  async read(
    @CurrentUser() user: AuthUser,
    @Body() dto: MarkNotificationsReadDto,
  ): Promise<UnreadCountDto> {
    return { unreadCount: await this.notifications.markRead(user.userId, dto.ids) };
  }
}
