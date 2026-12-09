import { Body, Controller, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErrors } from '../../common/decorators/api-errors.decorator';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { ErrorCode } from '../../common/errors/error-code';
import { PrismaService } from '../../prisma/prisma.service';
import { PresignDto, PresignResponseDto } from './dto/presign.dto';
import { UploadsService } from './uploads.service';

@ApiTags('uploads')
@ApiBearerAuth()
@Controller('uploads')
export class UploadsController {
  constructor(
    private readonly uploads: UploadsService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('presign')
  @ApiOperation({
    summary: '업로드용 presigned PUT URL 발급',
    description:
      'PROFILE 외 용도는 커플 연결이 필요합니다. 받은 key 를 그림/프로필 API 에 넘깁니다.',
  })
  @ApiCreatedResponse({ type: PresignResponseDto })
  @ApiErrors(
    ErrorCode.UNAUTHORIZED,
    ErrorCode.VALIDATION_FAILED,
    ErrorCode.UNSUPPORTED_CONTENT_TYPE,
    ErrorCode.COUPLE_NOT_FOUND,
  )
  async presign(
    @CurrentUser() user: AuthUser,
    @Body() dto: PresignDto,
  ): Promise<PresignResponseDto> {
    const membership = await this.prisma.coupleMember.findFirst({
      where: { userId: user.userId, active: true },
      select: { coupleId: true },
    });
    return this.uploads.presign(
      { userId: user.userId, coupleId: membership?.coupleId ?? null },
      dto.purpose,
      dto.contentType,
    );
  }
}
