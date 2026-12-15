import { Global, Module } from '@nestjs/common';
import { MetricsService } from '../metrics/metrics.service';
import { SharedCacheService } from './shared-cache.service';

@Global()
@Module({
  providers: [SharedCacheService, MetricsService],
  exports: [SharedCacheService, MetricsService],
})
export class InfrastructureModule {}
