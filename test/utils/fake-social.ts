import { AppException } from '../../src/common/errors/app.exception';
import { ErrorCode } from '../../src/common/errors/error-code';
import { SocialProfile, SocialVerifier } from '../../src/modules/auth/verifiers/social-verifier';

/**
 * 가짜 소셜 검증기. 토큰 형식: "valid:<providerUserId>[:<name>]"
 * 그 외 토큰은 INVALID_SOCIAL_TOKEN.
 */
export class FakeSocialVerifier implements SocialVerifier {
  async verify(token: string): Promise<SocialProfile> {
    const [prefix, providerUserId, name] = token.split(':');
    if (prefix !== 'valid' || !providerUserId) {
      throw new AppException(ErrorCode.INVALID_SOCIAL_TOKEN);
    }
    return { providerUserId, name, email: `${providerUserId}@example.com` };
  }
}

export function fakeSocialVerifiers(): Record<'KAKAO' | 'APPLE' | 'GOOGLE', SocialVerifier> {
  const fake = new FakeSocialVerifier();
  return { KAKAO: fake, APPLE: fake, GOOGLE: fake };
}
