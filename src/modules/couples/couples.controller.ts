import { Body, Controller, Delete, Get, HttpCode, Patch, Post, UseGuards } from '@nestjs/common';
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
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { ErrorCode } from '../../common/errors/error-code';
import { CoupleMemberGuard } from '../../common/guards/couple-member.guard';
import { CouplesService } from './couples.service';
import {
  CoupleDto,
  InviteCodeDto,
  JoinCoupleDto,
  PartnerDeviceDto,
  UpdateCoupleDto,
  UpdateCoupleMeDto,
} from './dto/couple.dto';
import { InviteCodesService } from './invite-codes.service';

@ApiTags('couple')
@ApiBearerAuth()
@ApiErrors(ErrorCode.UNAUTHORIZED)
@Controller('couple')
export class CouplesController {
  constructor(
    private readonly couples: CouplesService,
    private readonly inviteCodes: InviteCodesService,
  ) {}

  @Post('invite-codes')
  @ApiOperation({ summary: '내 초대 코드 생성 (기존 코드 무효, 24시간 유효)' })
  @ApiCreatedResponse({ type: InviteCodeDto })
  @ApiErrors(ErrorCode.ALREADY_COUPLED)
  createCode(@CurrentUser() user: AuthUser): Promise<InviteCodeDto> {
    return this.inviteCodes.create(user.userId);
  }

  @Get('invite-codes/current')
  @ApiOperation({ summary: '내 활성 초대 코드' })
  @ApiOkResponse({ type: InviteCodeDto })
  @ApiErrors(ErrorCode.NOT_FOUND)
  currentCode(@CurrentUser() user: AuthUser): Promise<InviteCodeDto> {
    return this.inviteCodes.current(user.userId);
  }

  @Post('join')
  @ApiOperation({
    summary: '초대 코드로 연결',
    description:
      '실패 시 details 에 failedAttempts/maxAttempts/remainingAttempts. 5회 연속 실패 시 1분 잠금. 코드를 만든 사람에게 couple:connected 이벤트.',
  })
  @ApiCreatedResponse({ type: CoupleDto })
  @ApiErrors(
    ErrorCode.VALIDATION_FAILED,
    ErrorCode.CODE_NOT_FOUND,
    ErrorCode.CODE_EXPIRED,
    ErrorCode.CODE_OWN,
    ErrorCode.ALREADY_COUPLED,
    ErrorCode.INVITE_LOCKED,
  )
  join(@CurrentUser() user: AuthUser, @Body() dto: JoinCoupleDto): Promise<CoupleDto> {
    return this.inviteCodes.join(user.userId, dto.code);
  }

  @Get()
  @UseGuards(CoupleMemberGuard)
  @ApiOperation({ summary: '커플 정보 (상대·D+N·다음 기념일·사진·연속 기록)' })
  @ApiOkResponse({ type: CoupleDto })
  @ApiErrors(ErrorCode.COUPLE_NOT_FOUND)
  get(@CurrentCouple() couple: CoupleContext): Promise<CoupleDto> {
    return this.couples.get(couple);
  }

  @Patch()
  @UseGuards(CoupleMemberGuard)
  @ApiOperation({ summary: '사귄 날짜·우리 사진 수정 (둘 다 반영, couple:updated)' })
  @ApiOkResponse({ type: CoupleDto })
  @ApiErrors(ErrorCode.VALIDATION_FAILED, ErrorCode.INVALID_START_DATE, ErrorCode.COUPLE_NOT_FOUND)
  update(@CurrentCouple() couple: CoupleContext, @Body() dto: UpdateCoupleDto): Promise<CoupleDto> {
    return this.couples.update(couple, dto);
  }

  @Patch('me')
  @UseGuards(CoupleMemberGuard)
  @ApiOperation({ summary: '내가 상대를 부르는 애칭 (최대 10자, 비우면 상대 이름)' })
  @ApiOkResponse({ type: CoupleDto })
  @ApiErrors(ErrorCode.VALIDATION_FAILED, ErrorCode.COUPLE_NOT_FOUND)
  updateMe(
    @CurrentCouple() couple: CoupleContext,
    @Body() dto: UpdateCoupleMeDto,
  ): Promise<CoupleDto> {
    return this.couples.setNickname(couple, dto.nicknameForPartner);
  }

  @Get('partner-device')
  @UseGuards(CoupleMemberGuard)
  @ApiOperation({ summary: '상대 기기 플랫폼·화면 크기 (잠금화면 미리보기용)' })
  @ApiOkResponse({ type: PartnerDeviceDto })
  @ApiErrors(ErrorCode.COUPLE_NOT_FOUND, ErrorCode.NOT_FOUND)
  partnerDevice(@CurrentCouple() couple: CoupleContext): Promise<PartnerDeviceDto> {
    return this.couples.partnerDevice(couple);
  }

  @Delete()
  @HttpCode(204)
  @UseGuards(CoupleMemberGuard)
  @ApiOperation({ summary: '연결 해제 (둘 다 접근 불가, 30일 보관 후 삭제)' })
  @ApiNoContentResponse()
  @ApiErrors(ErrorCode.COUPLE_NOT_FOUND)
  async disconnect(@CurrentCouple() couple: CoupleContext): Promise<void> {
    await this.couples.disconnect(couple.coupleId, 'DISCONNECTED', couple.userId);
  }
}
