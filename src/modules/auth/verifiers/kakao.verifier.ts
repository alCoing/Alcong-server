import { Injectable } from '@nestjs/common';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-code';
import { AppConfigService } from '../../../config/app-config.service';
import { SocialProfile, SocialVerifier } from './social-verifier';

interface KakaoTokenInfoResponse {
  id: number;
  app_id: number;
  expires_in: number;
}

interface KakaoUserResponse {
  id: number;
  kakao_account?: {
    email?: string;
    profile?: { nickname?: string };
  };
}

const KAKAO_TOKEN_INFO_URL = 'https://kapi.kakao.com/v1/user/access_token_info';
const KAKAO_ME_URL = 'https://kapi.kakao.com/v2/user/me';
const TIMEOUT_MS = 5_000;

/**
 * 카카오 access token 검증.
 * 1) 토큰 정보로 우리 앱(KAKAO_APP_ID)에서 발급된 토큰인지 확인 — 다른 카카오 앱의 토큰 거부
 * 2) 사용자 정보 조회
 */
@Injectable()
export class KakaoVerifier implements SocialVerifier {
  constructor(private readonly config: AppConfigService) {}

  async verify(token: string): Promise<SocialProfile> {
    const appId = this.config.get('KAKAO_APP_ID');
    if (!appId) {
      throw new AppException(ErrorCode.SOCIAL_PROVIDER_UNAVAILABLE, { provider: 'KAKAO' });
    }

    const info = await this.call<KakaoTokenInfoResponse>(KAKAO_TOKEN_INFO_URL, token);
    if (String(info.app_id) !== appId) throw new AppException(ErrorCode.INVALID_SOCIAL_TOKEN);

    const body = await this.call<KakaoUserResponse>(KAKAO_ME_URL, token);
    return {
      providerUserId: String(body.id),
      email: body.kakao_account?.email,
      name: body.kakao_account?.profile?.nickname,
    };
  }

  private async call<T>(url: string, token: string): Promise<T> {
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new AppException(ErrorCode.SOCIAL_PROVIDER_UNAVAILABLE, { provider: 'KAKAO' });
    }
    if (res.status === 401) throw new AppException(ErrorCode.INVALID_SOCIAL_TOKEN);
    if (!res.ok) {
      throw new AppException(ErrorCode.SOCIAL_PROVIDER_UNAVAILABLE, { provider: 'KAKAO' });
    }
    return (await res.json()) as T;
  }
}
