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
  ValidatedAdminSession,
  ValidatedTeamSession,
} from '../../auth/session.service';

interface AuthenticatedRequest extends Request {
  team?: { id: string };
  admin?: { id: string };
  __validatedTeamSession?: ValidatedTeamSession;
  __validatedAdminSession?: ValidatedAdminSession;
}

/**
 * Tracks rate limits by validated team/admin identity so 500+ participants
 * sharing a college Wi-Fi NAT IP never throttle one another.
 * For login endpoints, keys by (clientIp, normalizedTeamCode/username) so
 * distinct teams behind the same NAT IP never starve each other while
 * brute-force attempts against any target credential remain strictly limited.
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
        typedReq.__validatedTeamSession = validated;
        return `team:${validated.team.id}`;
      }
    }

    const adminCookie = typedReq.cookies?.[ADMIN_SESSION_COOKIE] as string | undefined;
    if (adminCookie) {
      const validated = await this.sessionService.validateAdminSession(adminCookie);
      if (validated) {
        typedReq.__validatedAdminSession = validated;
        return `admin:${validated.admin.id}`;
      }
    }

    const ip = typedReq.ip ?? 'unknown';
    const path = typedReq.path ?? typedReq.originalUrl ?? '';
    const body = typedReq.body as Record<string, unknown> | undefined;

    if (
      typedReq.method === 'POST' &&
      path.includes('/auth/team/login') &&
      typeof body?.teamCode === 'string' &&
      body.teamCode.trim().length > 0
    ) {
      const normalizedCode = body.teamCode.trim().toUpperCase().slice(0, 64);
      return `login:team:${ip}:${normalizedCode}`;
    }

    if (
      typedReq.method === 'POST' &&
      path.includes('/auth/admin/login') &&
      typeof body?.username === 'string' &&
      body.username.trim().length > 0
    ) {
      const normalizedUser = body.username.trim().toLowerCase().slice(0, 64);
      return `login:admin:${ip}:${normalizedUser}`;
    }

    return `ip:${ip}`;
  }
}
