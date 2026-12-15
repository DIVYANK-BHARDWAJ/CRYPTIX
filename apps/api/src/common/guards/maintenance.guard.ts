import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { SharedCacheService } from '../cache/shared-cache.service';
import { CryptixHttpException } from '../exceptions/cryptix.exception';

@Injectable()
export class MaintenanceGuard implements CanActivate {
  constructor(private readonly cache: SharedCacheService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<Request>();
    const path = req.path ?? req.url ?? '';

    // Always permit health probes and admin control/auth endpoints during recovery
    if (
      path.includes('/health/') ||
      path.includes('/admin') ||
      path.includes('/auth/admin')
    ) {
      return true;
    }

    const state = await this.cache.getEmergencyMaintenance();
    if (state.enabled) {
      throw new CryptixHttpException(
        'MAINTENANCE_MODE',
        state.reason || 'Platform is temporarily in emergency maintenance recovery mode',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return true;
  }
}
