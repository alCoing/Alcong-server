import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrors } from '../../common/decorators/api-errors.decorator';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { ErrorCode } from '../../common/errors/error-code';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { AuthService } from './auth.service';
import { LoginDto, LoginResponseDto, RefreshDto, TokenPairDto } from './dto/auth.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @UseGuards(RateLimitGuard)
  @RateLimit('login')
  @ApiOperation({ summary: '소셜 로그인 (최초 로그인 시 가입)' })
  @ApiCreatedResponse({ type: LoginResponseDto })
  @ApiErrors(
    ErrorCode.VALIDATION_FAILED,
    ErrorCode.INVALID_SOCIAL_TOKEN,
    ErrorCode.SOCIAL_PROVIDER_UNAVAILABLE,
    ErrorCode.TOO_MANY_REQUESTS,
  )
  login(@Body() dto: LoginDto): Promise<LoginResponseDto> {
    return this.auth.login(dto);
  }

  @Public()
  @Post('refresh')
  @UseGuards(RateLimitGuard)
  @RateLimit('refresh')
  @ApiOperation({ summary: '토큰 갱신 (refresh token 회전)' })
  @ApiCreatedResponse({ type: TokenPairDto })
  @ApiErrors(
    ErrorCode.INVALID_REFRESH_TOKEN,
    ErrorCode.REFRESH_TOKEN_REUSED,
    ErrorCode.TOO_MANY_REQUESTS,
  )
  refresh(@Body() dto: RefreshDto): Promise<TokenPairDto> {
    return this.auth.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: '로그아웃 (현재 기기 refresh 폐기, 푸시 비활성)' })
  @ApiNoContentResponse()
  @ApiErrors(ErrorCode.UNAUTHORIZED)
  logout(@CurrentUser() user: AuthUser): Promise<void> {
    return this.auth.logout(user);
  }
}
