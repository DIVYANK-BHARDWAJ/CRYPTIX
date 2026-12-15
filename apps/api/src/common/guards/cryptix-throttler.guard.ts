import { Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ThrottlerGuard,
  ThrottlerModuleOptions,
  ThrottlerStorage,
} from '@nestjs/throttler';
import { Request } from 'express';
import {
  ADMIN_SESSION_COOKIE,
  SessionService,
  TEAM_SESSION_COOKIE,
} from '../../auth/session.service';

interface AuthenticatedRequest extends Request {
  team?: { id: string };
  admin?: { id: string };
}

/**
 * Tracks rate limits by validated team/admin identity so 200+ participants
 * sharing a college Wi-Fi NAT IP never throttle one another, while forged or
 * arbitrary session cookies fall back to IP tracking (preventing bucket-evasion
 * or unbounded memory growth).
 */
@Injectable()
export class CryptixThrottlerGuard extends ThrottlerGuard {
  constructor(
    @Inject('THROTTLER:MODULE_OPTIONS')
    options: ThrottlerModuleOptions,
    storageService: ThrottlerStorage,
    reflector: Reflector,
    private readonly sessionService: SessionService,
  ) {
    super(options, storageService, reflector);
  }

  protected async getTracker(req: Record<string, unknown>): Promise<string> {
    const typedReq = req as unknown as AuthenticatedRequest;
    if (typedReq.team?.id) {
      return `team:${typedReq.team.id}`;
    }
    if (typedReq.admin?.id) {
      return `admin:${typedReq.admin.id}`;
    }

    const teamCookie = typedReq.cookies?.[TEAM_SESSION_COOKIE] as string | undefined;
    if (teamCookie) {
      const validated = await this.sessionService.validateTeamSession(teamCookie);
      if (validated) {
        return `team:${validated.team.id}`;
      }
    }

    const adminCookie = typedReq.cookies?.[ADMIN_SESSION_COOKIE] as string | undefined;
    if (adminCookie) {
      const validated = await this.sessionService.validateAdminSession(adminCookie);
      if (validated) {
        return `admin:${validated.admin.id}`;
      }
    }

    return `ip:${typedReq.ip ?? 'unknown'}`;
  }
}
