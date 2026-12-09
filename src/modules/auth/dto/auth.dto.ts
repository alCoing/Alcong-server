import { ApiProperty } from '@nestjs/swagger';
import { AuthProvider } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsString, MaxLength, ValidateNested } from 'class-validator';
import { DeviceInfoDto } from '../../users/dto/device-info.dto';
import { OnboardingState, UserDto } from '../../users/dto/user.dto';

export class LoginDto {
  @ApiProperty({ enum: AuthProvider, example: AuthProvider.KAKAO })
  @IsEnum(AuthProvider)
  provider: AuthProvider;

  @ApiProperty({
    description: '카카오: access token / 애플: identity token / 구글: ID token',
    example: 'kakao-access-token',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(8192)
  token: string;

  @ApiProperty({ type: DeviceInfoDto })
  @ValidateNested()
  @Type(() => DeviceInfoDto)
  device: DeviceInfoDto;
}

export class RefreshDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  refreshToken: string;
}

export class TokenPairDto {
  @ApiProperty({ description: 'Access token (15분)' })
  accessToken: string;

  @ApiProperty({ description: 'Refresh token (30일, 사용 시 회전)' })
  refreshToken: string;

  @ApiProperty()
  accessTokenExpiresAt: Date;
}

export class LoginResponseDto extends TokenPairDto {
  @ApiProperty({ type: UserDto })
  user: UserDto;

  @ApiProperty({ enum: OnboardingState })
  onboardingState: OnboardingState;
}
