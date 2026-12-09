import { ApiProperty } from '@nestjs/swagger';
import { AuthProvider, User } from '@prisma/client';
import { CoupleSummaryDto } from '../../couples/dto/couple.dto';

export enum OnboardingState {
  NEED_COUPLE = 'NEED_COUPLE',
  NEED_COUPLE_INFO = 'NEED_COUPLE_INFO',
  NEED_PET = 'NEED_PET',
  DONE = 'DONE',
}

export class UserDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '민우' })
  name: string;

  @ApiProperty({ nullable: true, type: String, example: null })
  profileImageKey: string | null;

  @ApiProperty({ nullable: true, type: String, description: '프로필 이미지 presigned URL' })
  profileImageUrl: string | null;

  @ApiProperty({ example: 'Asia/Seoul' })
  timezone: string;

  @ApiProperty({ example: '09:00', description: '오늘의 주제 알림 시간(HH:mm, 사용자 시간대)' })
  topicAlarmTime: string;

  @ApiProperty()
  createdAt: Date;

  static from(user: User, profileImageUrl: string | null): UserDto {
    return {
      id: user.id,
      name: user.name,
      profileImageKey: user.profileImageKey,
      profileImageUrl,
      timezone: user.timezone,
      topicAlarmTime: user.topicAlarmTime,
      createdAt: user.createdAt,
    };
  }
}

export class MeResponseDto extends UserDto {
  @ApiProperty({ enum: OnboardingState })
  onboardingState: OnboardingState;

  @ApiProperty({ format: 'uuid', description: '현재 요청한 기기 ID' })
  deviceId: string;

  @ApiProperty({
    type: CoupleSummaryDto,
    nullable: true,
    description: '커플 요약 (미연결 시 null)',
  })
  couple: CoupleSummaryDto | null;

  @ApiProperty({
    enum: AuthProvider,
    isArray: true,
    example: [AuthProvider.KAKAO],
    description: '연결된 소셜 로그인 (설정 "로그인: 카카오 계정")',
  })
  providers: AuthProvider[];
}
