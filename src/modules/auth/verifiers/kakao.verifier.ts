import { Injectable } from '@nestjs/common';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-code';
import { SocialProfile, SocialVerifier } from './social-verifier';

interface KakaoUserResponse {
  id: number;
  kakao_account?: {
    email?: string;
    profile?: { nickname?: string };
  };
}

const KAKAO_ME_URL = 'https://kapi.kakao.com/v2/user/me';
const TIMEOUT_MS = 5_000;

/** 카카오 access token 으로 사용자 정보 조회 */
@Injectable()
export class KakaoVerifier implements SocialVerifier {
  async verify(token: string): Promise<SocialProfile> {
    let res: Response;
    try {
      res = await fetch(KAKAO_ME_URL, {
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
    const body = (await res.json()) as KakaoUserResponse;
    return {
      providerUserId: String(body.id),
      email: body.kakao_account?.email,
      name: body.kakao_account?.profile?.nickname,
    };
  }
}
