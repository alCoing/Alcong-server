import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { isValidTimezone } from '../../../common/time/local-date';

@ValidatorConstraint({ name: 'timezone' })
export class IsTimezone implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && isValidTimezone(value);
  }

  defaultMessage(): string {
    return 'timezone must be a valid IANA timezone';
  }
}

export class UpdateMeDto {
  @ApiPropertyOptional({ example: '민우', maxLength: 20 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  name?: string;

  @ApiPropertyOptional({ description: '업로드한 프로필 이미지 키' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  profileImageKey?: string;

  @ApiPropertyOptional({ example: 'Asia/Seoul' })
  @IsOptional()
  @Validate(IsTimezone)
  timezone?: string;

  @ApiPropertyOptional({ example: '09:00' })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'topicAlarmTime must be HH:mm' })
  topicAlarmTime?: string;
}
