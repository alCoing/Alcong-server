import { Logger } from '@nestjs/common';
import { PushMessage, PushProvider, PushResult } from './push-provider';

/** FCM 설정이 없을 때(로컬 개발) 발송 대신 종류만 로그로 남긴다. 본문은 남기지 않는다 */
export class LogPushProvider extends PushProvider {
  private readonly logger = new Logger(LogPushProvider.name);

  async send(tokens: string[], message: PushMessage): Promise<PushResult> {
    this.logger.debug(`push skipped type=${message.data.type} devices=${tokens.length}`);
    return { invalidTokens: [] };
  }
}
