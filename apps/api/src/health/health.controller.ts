import { Controller, Get, HttpStatus, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Response } from 'express';
import { HealthResponse } from '@cryptix/shared';
import { PrismaService } from '../prisma/prisma.service';
import { Public } from '../common/decorators/auth.decorators';
import { SharedCacheService } from '../common/cache/shared-cache.service';
import { MetricsService } from '../common/metrics/metrics.service';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import { Argon2LimiterService } from '../auth/argon2-limiter.service';

@ApiTags('Health')
@Controller('health')
@SkipThrottle()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: SharedCacheService,
    private readonly metrics: MetricsService,
    private readonly argon2Limiter: Argon2LimiterService,
  ) {}

  @Public()
  @Get('live')
  @ApiOperation({ summary: 'Liveness probe' })
  @ApiResponse({ status: 200, description: 'Service process is alive' })
  getLiveness(): HealthResponse {
    return {
      status: 'ok',
      service: 'cryptix-api',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }

  @Public()
  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe with PostgreSQL connectivity and maintenance verification' })
  @ApiResponse({ status: 200, description: 'Service and database are ready' })
  @ApiResponse({ status: 503, description: 'Database dependency is unavailable or maintenance active' })
  async getReadiness(@Res() res: Response): Promise<void> {
    const [dbCheck, maintenance] = await Promise.all([
      this.prisma.checkHealth(),
      this.cache.getEmergencyMaintenance(),
    ]);
    const isHealthy = dbCheck.status === 'up' && !maintenance.enabled;

    const payload: HealthResponse = {
      status: isHealthy ? 'ok' : 'error',
      service: 'cryptix-api',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      checks: {
        database: dbCheck,
      },
    };

    res.status(isHealthy ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE).json(payload);
  }

  @Get('details')
  @UseGuards(AdminAuthGuard)
  @ApiOperation({ summary: 'Restricted operational health, cache, and runtime metrics (Admin only)' })
  async getOperationalDetails() {
    const [dbCheck, redisOk, maintenance] = await Promise.all([
      this.prisma.checkHealth(),
      this.cache.pingRedis(),
      this.cache.getEmergencyMaintenance(),
    ]);
    return {
      status: dbCheck.status === 'up' && !maintenance.enabled ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      database: dbCheck,
      redis: { reachable: redisOk, ...this.cache.getStats() },
      maintenance,
      argon2: this.argon2Limiter.getStats(),
      metrics: this.metrics.getSnapshot(),
    };
  }
}
