export interface PushMessage {
  title: string;
  body: string;
  /** 앱이 화면 이동·위젯 갱신에 쓰는 데이터 (문자열만) */
  data: Record<string, string>;
}

export interface PushResult {
  /** 더 이상 유효하지 않은 토큰 (비활성 처리 대상) */
  invalidTokens: string[];
}

/** 푸시 발송 어댑터 (FCM 기본, 필요 시 APNs 추가). 테스트에서는 가짜 구현을 주입 */
export abstract class PushProvider {
  abstract send(tokens: string[], message: PushMessage): Promise<PushResult>;
}
