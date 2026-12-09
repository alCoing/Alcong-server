import { AuthProvider } from '@prisma/client';

export interface SocialProfile {
  providerUserId: string;
  email?: string;
  name?: string;
}

/** 소셜 토큰 검증 어댑터. 테스트에서는 가짜 구현을 주입한다 */
export interface SocialVerifier {
  verify(token: string): Promise<SocialProfile>;
}

export type SocialVerifiers = Record<AuthProvider, SocialVerifier>;

export const SOCIAL_VERIFIERS = Symbol('SOCIAL_VERIFIERS');
