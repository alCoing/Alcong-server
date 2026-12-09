import { Body, Controller, Delete, Get, HttpCode, Patch, Put } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrors } from '../../common/decorators/api-errors.decorator';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { ErrorCode } from '../../common/errors/error-code';
import { CouplesService } from '../couples/couples.service';
import { StorageUrls } from '../storage/storage-urls.service';
import { DevicesService } from './devices.service';
import { DeviceUpdateDto } from './dto/device-info.dto';
import { NotificationPrefsDto, UpdateNotificationPrefsDto } from './dto/notification-prefs.dto';
import { UpdateMeDto } from './dto/update-me.dto';
import { MeResponseDto, UserDto } from './dto/user.dto';
import { OnboardingService } from './onboarding.service';
import { UsersService } from './users.service';

@ApiTags('me')
@ApiBearerAuth()
@ApiErrors(ErrorCode.UNAUTHORIZED)
@Controller('me')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly devices: DevicesService,
    private readonly onboarding: OnboardingService,
    private readonly couples: CouplesService,
    private readonly urls: StorageUrls,
  ) {}

  @Get()
  @ApiOperation({ summary: '내 프로필 + 온보딩 상태' })
  @ApiOkResponse({ type: MeResponseDto })
  async me(@CurrentUser() auth: AuthUser): Promise<MeResponseDto> {
    return this.buildMe(auth);
  }

  @Patch()
  @ApiOperation({ summary: '프로필 수정' })
  @ApiOkResponse({ type: MeResponseDto })
  @ApiErrors(ErrorCode.VALIDATION_FAILED)
  async update(@CurrentUser() auth: AuthUser, @Body() dto: UpdateMeDto): Promise<MeResponseDto> {
    await this.users.update(auth.userId, dto);
    return this.buildMe(auth);
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({ summary: '회원 탈퇴 (즉시 삭제, 되돌릴 수 없음)' })
  @ApiNoContentResponse()
  async delete(@CurrentUser() auth: AuthUser): Promise<void> {
    await this.users.deleteAccount(auth.userId);
  }

  @Put('devices/current')
  @ApiOperation({ summary: '현재 기기의 푸시 토큰·화면 크기 갱신' })
  @ApiOkResponse({ description: '갱신됨' })
  @ApiErrors(ErrorCode.VALIDATION_FAILED, ErrorCode.NOT_FOUND)
  async updateDevice(
    @CurrentUser() auth: AuthUser,
    @Body() dto: DeviceUpdateDto,
  ): Promise<{ ok: true }> {
    await this.devices.updateCurrent(auth.userId, auth.deviceId, dto);
    return { ok: true };
  }

  @Get('notification-prefs')
  @ApiOperation({ summary: '알림 설정 조회' })
  @ApiOkResponse({ type: NotificationPrefsDto })
  getPrefs(@CurrentUser() auth: AuthUser): Promise<NotificationPrefsDto> {
    return this.users.getNotificationPrefs(auth.userId);
  }

  @Patch('notification-prefs')
  @ApiOperation({ summary: '알림 설정 토글' })
  @ApiOkResponse({ type: NotificationPrefsDto })
  updatePrefs(
    @CurrentUser() auth: AuthUser,
    @Body() dto: UpdateNotificationPrefsDto,
  ): Promise<NotificationPrefsDto> {
    return this.users.updateNotificationPrefs(auth.userId, dto);
  }

  private async buildMe(auth: AuthUser): Promise<MeResponseDto> {
    const user = await this.users.get(auth.userId);
    return {
      ...UserDto.from(user, await this.urls.get(user.profileImageKey)),
      onboardingState: await this.onboarding.compute(auth.userId),
      deviceId: auth.deviceId,
      couple: await this.couples.summaryFor(auth.userId),
      providers: await this.users.providers(auth.userId),
    };
  }
}
