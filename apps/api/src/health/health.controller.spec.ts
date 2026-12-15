import { HttpStatus } from '@nestjs/common';
import { Response } from 'express';
import { HealthController } from './health.controller';
import { PrismaService } from '../prisma/prisma.service';
import { SharedCacheService } from '../common/cache/shared-cache.service';
import { MetricsService } from '../common/metrics/metrics.service';
import { Argon2LimiterService } from '../auth/argon2-limiter.service';

describe('HealthController', () => {
  let controller: HealthController;
  let prismaMock: { checkHealth: jest.Mock };

  beforeEach(() => {
    prismaMock = {
      checkHealth: jest.fn(),
    };
    const cacheMock = {
      getEmergencyMaintenance: jest.fn().mockResolvedValue({ enabled: false }),
      pingRedis: jest.fn().mockResolvedValue(true),
      getStats: jest.fn().mockReturnValue({ backend: 'in-memory', hits: 0, misses: 0 }),
    } as unknown as SharedCacheService;
    const metricsMock = {
      getSnapshot: jest.fn().mockReturnValue({}),
    } as unknown as MetricsService;
    const argon2Mock = {
      getStats: jest.fn().mockReturnValue({ active: 0, queued: 0, maxConcurrent: 8 }),
    } as unknown as Argon2LimiterService;
    controller = new HealthController(
      prismaMock as unknown as PrismaService,
      cacheMock,
      metricsMock,
      argon2Mock,
    );
  });

  it('returns liveness ok', () => {
    const res = controller.getLiveness();
    expect(res.status).toBe('ok');
    expect(res.service).toBe('cryptix-api');
  });

  it('returns 200 when database is up', async () => {
    prismaMock.checkHealth.mockResolvedValue({ status: 'up', latencyMs: 2 });
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const res = { status } as unknown as Response;

    await controller.getReadiness(res);

    expect(status).toHaveBeenCalledWith(HttpStatus.OK);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'ok',
        checks: { database: { status: 'up', latencyMs: 2 } },
      }),
    );
  });

  it('returns 503 when database is down', async () => {
    prismaMock.checkHealth.mockResolvedValue({ status: 'down', latencyMs: 5 });
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const res = { status } as unknown as Response;

    await controller.getReadiness(res);

    expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'error',
        checks: { database: { status: 'down', latencyMs: 5 } },
      }),
    );
  });
});
