import { ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import {
  ADMIN_CSRF_COOKIE,
  ADMIN_SESSION_COOKIE,
  SessionService,
} from './session.service';
import { AdminAuthGuard } from './guards/admin-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { EnvConfig } from '../config/env.validation';

describe('SessionService & Unified AdminAuthGuard', () => {
  const configMock = {
    get: (key: string) => {
      if (key === 'SESSION_SECRET') return 'test-session-secret-at-least-32-chars';
      if (key === 'SESSION_TTL_HOURS') return 12;
      if (key === 'NODE_ENV') return 'test';
      if (key === 'FRONTEND_URL') return 'http://localhost:5173';
      return undefined;
    },
  } as unknown as ConfigService<EnvConfig, true>;

  it('hashes tokens deterministically and verifies in constant time', () => {
    const sessionService = new SessionService({} as PrismaService, configMock);
    const raw = sessionService.generateRawToken();
    const hash = sessionService.hashToken(raw);

    expect(hash).toHaveLength(64);
    expect(sessionService.constantTimeTokenHashMatch(raw, hash)).toBe(true);
    expect(sessionService.constantTimeTokenHashMatch(`${raw}x`, hash)).toBe(false);
  });

  it('binds CSRF tokens to the specific session and rejects cross-session reuse', () => {
    const sessionService = new SessionService({} as PrismaService, configMock);
    const tokenA = sessionService.generateRawToken();
    const tokenB = sessionService.generateRawToken();
    const csrfA = sessionService.deriveCsrfToken(sessionService.hashToken(tokenA));

    const validReq = {
      cookies: { [ADMIN_CSRF_COOKIE]: csrfA },
      header: (name: string) =>
        name.toLowerCase() === 'x-csrf-token' ? csrfA : undefined,
    } as unknown as Request;

    expect(sessionService.verifyCsrf(validReq, ADMIN_CSRF_COOKIE, tokenA)).toBe(true);
    expect(sessionService.verifyCsrf(validReq, ADMIN_CSRF_COOKIE, tokenB)).toBe(false);
  });

  it('rejects expired team sessions and inactive admin sessions', async () => {
    const prismaMock = {
      session: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'sess-1',
            subjectType: 'TEAM',
            expiresAt: new Date(Date.now() - 1000),
            revokedAt: null,
            team: { id: 'team-1' },
          })
          .mockResolvedValueOnce({
            id: 'sess-2',
            subjectType: 'ADMIN',
            expiresAt: new Date(Date.now() + 60_000),
            revokedAt: null,
            admin: { id: 'admin-1', username: 'disabled', isActive: false },
          }),
      },
    } as unknown as PrismaService;

    const sessionService = new SessionService(prismaMock, configMock);
    const raw = sessionService.generateRawToken();

    expect(await sessionService.validateTeamSession(raw)).toBeNull();
    expect(await sessionService.validateAdminSession(raw)).toBeNull();
  });

  it('allows any active unified administrator through AdminAuthGuard', async () => {
    const sessionService = {
      validateAdminSession: jest.fn().mockResolvedValue({
        sessionId: 'sess-admin',
        admin: { id: 'admin-1', username: 'org1', isActive: true, lastLoginAt: null },
      }),
      verifyCsrf: jest.fn().mockReturnValue(true),
    } as unknown as SessionService;

    const guard = new AdminAuthGuard(sessionService);
    const req: Record<string, unknown> = {
      method: 'GET',
      cookies: { [ADMIN_SESSION_COOKIE]: 'raw-valid-token' },
    };

    const ctx = {
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;

    expect(await guard.canActivate(ctx)).toBe(true);
    expect(req.admin).toEqual({
      id: 'admin-1',
      username: 'org1',
      isActive: true,
      lastLoginAt: null,
    });
  });
});
