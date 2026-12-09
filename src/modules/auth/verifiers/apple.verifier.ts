import { Injectable } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-code';
import { AppConfigService } from '../../../config/app-config.service';
import { SocialProfile, SocialVerifier } from './social-verifier';

const APPLE_ISSUER = 'https://appleid.apple.com';
const APPLE_JWKS = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

/** 애플 identity token(JWT)을 애플 JWKS 로 검증. aud = 앱 번들 ID */
@Injectable()
export class AppleVerifier implements SocialVerifier {
  constructor(private readonly config: AppConfigService) {}

  async verify(token: string): Promise<SocialProfile> {
    const audience = this.config.get('APPLE_BUNDLE_ID');
    if (!audience) {
      throw new AppException(ErrorCode.SOCIAL_PROVIDER_UNAVAILABLE, { provider: 'APPLE' });
    }
    try {
      const { payload } = await jwtVerify(token, APPLE_JWKS, { issuer: APPLE_ISSUER, audience });
      if (!payload.sub) throw new Error('missing sub');
      return {
        providerUserId: payload.sub,
        email: typeof payload.email === 'string' ? payload.email : undefined,
      };
    } catch {
      throw new AppException(ErrorCode.INVALID_SOCIAL_TOKEN);
    }
  }
}
