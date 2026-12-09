import {
  PushMessage,
  PushProvider,
  PushResult,
} from '../../src/modules/notifications/push-provider';

export interface SentPush {
  token: string;
  message: PushMessage;
}

/** 발송 내역을 기록하는 가짜 푸시. invalidTokens 에 넣은 토큰은 무효로 응답 */
export class FakePushProvider extends PushProvider {
  readonly sent: SentPush[] = [];
  readonly invalidTokens = new Set<string>();

  async send(tokens: string[], message: PushMessage): Promise<PushResult> {
    for (const token of tokens) this.sent.push({ token, message });
    return { invalidTokens: tokens.filter((t) => this.invalidTokens.has(t)) };
  }

  /** 특정 토큰으로 간 메시지 */
  to(token: string): PushMessage[] {
    return this.sent.filter((s) => s.token === token).map((s) => s.message);
  }

  ofType(type: string): SentPush[] {
    return this.sent.filter((s) => s.message.data.type === type);
  }

  clear(): void {
    this.sent.length = 0;
    this.invalidTokens.clear();
  }
}
