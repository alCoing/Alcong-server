import { Module } from '@nestjs/common';
import { CommonModule } from './common/common.module';
import { LoggingModule } from './common/logging/logging.module';
import { AppConfigModule } from './config/config.module';
import { AuthModule } from './modules/auth/auth.module';
import { CanvasModule } from './modules/canvas/canvas.module';
import { ChatModule } from './modules/chat/chat.module';
import { CouplesModule } from './modules/couples/couples.module';
import { DrawingsModule } from './modules/drawings/drawings.module';
import { HealthModule } from './modules/health/health.module';
import { HomeModule } from './modules/home/home.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { MoodsModule } from './modules/moods/moods.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PetCoreModule } from './modules/pets/pet-core.module';
import { PetsModule } from './modules/pets/pets.module';
import { TopicsModule } from './modules/topics/topics.module';
import { WidgetsModule } from './modules/widgets/widgets.module';
import { XpModule } from './modules/xp/xp.module';
import { StorageModule } from './modules/storage/storage.module';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    AppConfigModule,
    LoggingModule,
    CommonModule,
    PrismaModule,
    RedisModule,
    HealthModule,
    AuthModule,
    UsersModule,
    RealtimeModule,
    StorageModule,
    NotificationsModule,
    PetCoreModule,
    XpModule,
    CouplesModule,
    DrawingsModule,
    HomeModule,
    PetsModule,
    TopicsModule,
    MoodsModule,
    ChatModule,
    CanvasModule,
    WidgetsModule,
    JobsModule,
  ],
})
export class AppModule {}
