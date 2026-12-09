import { Global, Module } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import { FcmPushProvider } from './fcm.push-provider';
import { LogPushProvider } from './log.push-provider';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { NotifyOnceService } from './notify-once.service';
import { PushProvider } from './push-provider';

@Global()
@Module({
  controllers: [NotificationsController],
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
    NotifyOnceService,
  ],
  exports: [NotificationsService, NotifyOnceService],
})
export class NotificationsModule {}
