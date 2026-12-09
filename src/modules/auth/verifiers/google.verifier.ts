import { Injectable } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-code';
import { AppConfigService } from '../../../config/app-config.service';
import { SocialProfile, SocialVerifier } from './social-verifier';

/** 구글 ID token 검증 (iOS/Android/Web 클라이언트 ID 모두 허용) */
@Injectable()
export class GoogleVerifier implements SocialVerifier {
  private readonly client = new OAuth2Client();

  constructor(private readonly config: AppConfigService) {}

  async verify(token: string): Promise<SocialProfile> {
    const audience = this.config.get('GOOGLE_CLIENT_IDS');
    if (audience.length === 0) {
      throw new AppException(ErrorCode.SOCIAL_PROVIDER_UNAVAILABLE, { provider: 'GOOGLE' });
    }
    try {
      const ticket = await this.client.verifyIdToken({ idToken: token, audience });
      const payload = ticket.getPayload();
      if (!payload?.sub) throw new Error('missing sub');
      return { providerUserId: payload.sub, email: payload.email, name: payload.name };
    } catch {
      throw new AppException(ErrorCode.INVALID_SOCIAL_TOKEN);
    }
  }
}
