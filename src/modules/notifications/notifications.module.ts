import { Global, Module } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import { FcmPushProvider } from './fcm.push-provider';
import { LogPushProvider } from './log.push-provider';
import { NotificationsService } from './notifications.service';
import { PushProvider } from './push-provider';

@Global()
@Module({
  providers: [
    {
      provide: PushProvider,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): PushProvider => {
        const serviceAccount = config.get('FIREBASE_SERVICE_ACCOUNT_JSON');
        return serviceAccount ? new FcmPushProvider(serviceAccount) : new LogPushProvider();
      },
    },
    NotificationsService,
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
