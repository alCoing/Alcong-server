import { Logger } from '@nestjs/common';
import { App, cert, initializeApp, ServiceAccount } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { PushMessage, PushProvider, PushResult } from './push-provider';

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

/** firebase-admin 으로 FCM 발송 */
export class FcmPushProvider extends PushProvider {
  private readonly logger = new Logger(FcmPushProvider.name);
  private readonly app: App;

  constructor(serviceAccountJson: string) {
    super();
    this.app = initializeApp(
      { credential: cert(JSON.parse(serviceAccountJson) as ServiceAccount) },
      'alcong',
    );
  }

  async send(tokens: string[], message: PushMessage): Promise<PushResult> {
    if (tokens.length === 0) return { invalidTokens: [] };
    const res = await getMessaging(this.app).sendEachForMulticast({
      tokens,
      notification: { title: message.title, body: message.body },
      data: message.data,
      apns: { payload: { aps: { sound: 'default', 'content-available': 1 } } },
      android: { priority: 'high' },
    });
    const invalidTokens: string[] = [];
    res.responses.forEach((r, i) => {
      if (r.success) return;
      if (r.error && INVALID_TOKEN_CODES.has(r.error.code)) invalidTokens.push(tokens[i]);
      else this.logger.warn(`push failed: ${r.error?.code ?? 'unknown'}`);
    });
    return { invalidTokens };
  }
}
