import { Global, Module } from '@nestjs/common';
import { RedisThrottlerStorage } from '../guards/redis-throttler.storage';
import { MetricsService } from '../metrics/metrics.service';
import { SharedCacheService } from './shared-cache.service';

@Global()
@Module({
  providers: [SharedCacheService, MetricsService, RedisThrottlerStorage],
  exports: [SharedCacheService, MetricsService, RedisThrottlerStorage],
})
export class InfrastructureModule {}
