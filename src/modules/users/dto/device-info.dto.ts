import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Platform } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class DeviceUpdateDto {
  @ApiPropertyOptional({ description: 'FCM 토큰', example: 'fcm-token' })
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  pushToken?: string;

  @ApiPropertyOptional({ description: 'iOS 위젯 전용 APNs 토큰(선택)' })
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  widgetPushToken?: string;

  @ApiPropertyOptional({ example: 1179 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  screenWidth?: number;

  @ApiPropertyOptional({ example: 2556 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  screenHeight?: number;

  @ApiPropertyOptional({ example: '18.2' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  osVersion?: string;

  @ApiPropertyOptional({ example: '1.0.0' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  appVersion?: string;
}

export class DeviceInfoDto extends DeviceUpdateDto {
  @ApiProperty({ enum: Platform, example: Platform.IOS })
  @IsEnum(Platform)
  platform: Platform;
}
