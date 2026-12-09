import { Global, Module } from '@nestjs/common';
import { RateLimitGuard } from './rate-limit/rate-limit.guard';
import { RateLimiter } from './rate-limit/rate-limiter.service';
import { Clock, SystemClock } from './time/clock';

@Global()
@Module({
  providers: [{ provide: Clock, useClass: SystemClock }, RateLimiter, RateLimitGuard],
  exports: [Clock, RateLimiter, RateLimitGuard],
})
export class CommonModule {}
