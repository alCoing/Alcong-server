import { Inject, Injectable } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageUrls } from '../storage/storage-urls.service';
import { DevicesService } from '../users/devices.service';
import { UserDto } from '../users/dto/user.dto';
import { OnboardingService } from '../users/onboarding.service';
import { AccessTokenService } from './access-token.service';
import { LoginDto, LoginResponseDto, TokenPairDto } from './dto/auth.dto';
import { RefreshTokenService } from './refresh-token.service';
import { SOCIAL_VERIFIERS, SocialProfile, SocialVerifiers } from './verifiers/social-verifier';

const DEFAULT_USER_NAME = '알콩';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(SOCIAL_VERIFIERS) private readonly verifiers: SocialVerifiers,
    private readonly accessTokens: AccessTokenService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly devices: DevicesService,
    private readonly onboarding: OnboardingService,
    private readonly urls: StorageUrls,
  ) {}

  async login(dto: LoginDto): Promise<LoginResponseDto> {
    const profile = await this.verifiers[dto.provider].verify(dto.token);
    const user = await this.findOrCreateUser(dto, profile);

    const { deviceId, refreshToken } = await this.prisma.$transaction(async (tx) => {
      const device = await this.devices.register(user.id, dto.device, tx);
      const token = await this.refreshTokens.issue(user.id, device.id, tx);
      return { deviceId: device.id, refreshToken: token };
    });

    const access = this.accessTokens.sign({ userId: user.id, deviceId });
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt,
      refreshToken,
      user: UserDto.from(user, await this.urls.get(user.profileImageKey)),
      onboardingState: await this.onboarding.compute(user.id),
    };
  }

  async refresh(token: string): Promise<TokenPairDto> {
    const rotated = await this.refreshTokens.rotate(token);
    const access = this.accessTokens.sign({
      userId: rotated.userId,
      deviceId: rotated.deviceId,
    });
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt,
      refreshToken: rotated.token,
    };
  }

  /** 현재 기기의 refresh 폐기 + 푸시 토큰 비활성 */
  async logout(auth: AuthUser): Promise<void> {
    await this.refreshTokens.revokeDevice(auth.deviceId);
    await this.devices.deactivate(auth.deviceId);
  }

  private async findOrCreateUser(dto: LoginDto, profile: SocialProfile): Promise<User> {
    const where = {
      provider_providerUserId: {
        provider: dto.provider,
        providerUserId: profile.providerUserId,
      },
    };
    const existing = await this.prisma.authIdentity.findUnique({ where, include: { user: true } });
    if (existing) return existing.user;

    try {
      return await this.prisma.user.create({
        data: {
          name: profile.name?.slice(0, 20) || DEFAULT_USER_NAME,
          identities: {
            create: {
              provider: dto.provider,
              providerUserId: profile.providerUserId,
              email: profile.email,
            },
          },
          notificationPref: { create: {} },
        },
      });
    } catch (e) {
      // 같은 계정으로 동시에 첫 로그인한 경우
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const raced = await this.prisma.authIdentity.findUniqueOrThrow({
          where,
          include: { user: true },
        });
        return raced.user;
      }
      throw e;
    }
  }
}
