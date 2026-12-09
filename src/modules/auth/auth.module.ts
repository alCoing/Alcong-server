import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AppConfigService } from '../../config/app-config.service';
import { UsersModule } from '../users/users.module';
import { AccessTokenService } from './access-token.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { RefreshTokenService } from './refresh-token.service';
import { AppleVerifier } from './verifiers/apple.verifier';
import { GoogleVerifier } from './verifiers/google.verifier';
import { KakaoVerifier } from './verifiers/kakao.verifier';
import { SOCIAL_VERIFIERS, SocialVerifiers } from './verifiers/social-verifier';

@Global()
@Module({
  imports: [
    UsersModule,
    JwtModule.registerAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        secret: config.get('JWT_ACCESS_SECRET'),
        signOptions: { algorithm: 'HS256' },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    AccessTokenService,
    RefreshTokenService,
    KakaoVerifier,
    AppleVerifier,
    GoogleVerifier,
    {
      provide: SOCIAL_VERIFIERS,
      inject: [KakaoVerifier, AppleVerifier, GoogleVerifier],
      useFactory: (
        kakao: KakaoVerifier,
        apple: AppleVerifier,
        google: GoogleVerifier,
      ): SocialVerifiers => ({ KAKAO: kakao, APPLE: apple, GOOGLE: google }),
    },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
  exports: [AccessTokenService, RefreshTokenService],
})
export class AuthModule {}
