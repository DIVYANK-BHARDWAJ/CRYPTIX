import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SessionSubjectType, TeamMemberStatus, TeamStatus } from '@prisma/client';
import * as crypto from 'crypto';
import { Request, Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { EnvConfig } from '../config/env.validation';

export const TEAM_SESSION_COOKIE = 'cryptix_team_session';
export const ADMIN_SESSION_COOKIE = 'cryptix_admin_session';
export const TEAM_CSRF_COOKIE = 'cryptix_team_csrf';
export const ADMIN_CSRF_COOKIE = 'cryptix_admin_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

export interface ValidatedTeamSession {
  sessionId: string;
  team: {
    id: string;
    eventId: string;
    teamName: string;
    teamCode: string;
    status: TeamStatus;
    currentClueOrder: number;
    score: number;
    startedAt: Date | null;
    completedAt: Date | null;
    solvedCount?: number;
  };
  member?: {
    id: string;
    fullName: string;
    email: string;
    isCreator: boolean;
    status: TeamMemberStatus;
    registeredAt: Date;
  };
}

export interface ValidatedAdminSession {
  sessionId: string;
  admin: {
    id: string;
    username: string;
    isActive: boolean;
    lastLoginAt: Date | null;
  };
}

@Injectable()
export class SessionService {
  private readonly sessionSecret: string;
  private readonly sessionTtlMs: number;
  private readonly isProduction: boolean;
  private readonly cookieSameSite: 'lax' | 'none';
  private readonly cookieSecure: boolean;
  private readonly frontendOrigin: string;
  private readonly teamSessionCache = new Map<
    string,
    { value: ValidatedTeamSession; expiresAt: number }
  >();
  private cacheHits = 0;
  private cacheMisses = 0;
  private static readonly SESSION_CACHE_TTL_MS = 2000;
  private static readonly SESSION_CACHE_MAX_ENTRIES = 2000;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<EnvConfig, true>,
  ) {
    this.sessionSecret = this.configService.get('SESSION_SECRET', { infer: true });
    const ttlHours = this.configService.get('SESSION_TTL_HOURS', { infer: true });
    this.sessionTtlMs = ttlHours * 60 * 60 * 1000;
    this.isProduction = this.configService.get('NODE_ENV', { infer: true }) === 'production';
    this.cookieSameSite = this.configService.get('COOKIE_SAME_SITE', { infer: true });
    this.cookieSecure = this.isProduction || this.cookieSameSite === 'none';
    this.frontendOrigin = new URL(
      this.configService.get('FRONTEND_URL', { infer: true }),
    ).origin;
  }

  generateRawToken(): string {
    return crypto.randomBytes(32).toString('base64url');
  }

  hashToken(rawToken: string): string {
    return crypto
      .createHmac('sha256', this.sessionSecret)
      .update(rawToken, 'utf8')
      .digest('hex');
  }

  /**
   * Derives a session-bound CSRF token from the session's tokenHash so CSRF
   * tokens cannot be reused across unrelated sessions.
   */
  deriveCsrfToken(tokenHash: string): string {
    return crypto
      .createHmac('sha256', this.sessionSecret)
      .update(`csrf:${tokenHash}`, 'utf8')
      .digest('base64url');
  }

  constantTimeTokenHashMatch(rawToken: string, storedHash: string): boolean {
    const computed = Buffer.from(this.hashToken(rawToken), 'hex');
    const expected = Buffer.from(storedHash, 'hex');
    if (computed.length !== expected.length) {
      return false;
    }
    return crypto.timingSafeEqual(computed, expected);
  }

  async createTeamSession(params: {
    teamId: string;
    teamMemberId?: string;
    priorRawToken?: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{ rawToken: string; csrfToken: string; expiresAt: Date }> {
    if (params.priorRawToken) {
      await this.revokeByRawToken(params.priorRawToken);
    }

    const rawToken = this.generateRawToken();
    const tokenHash = this.hashToken(rawToken);
    const csrfToken = this.deriveCsrfToken(tokenHash);
    const expiresAt = new Date(Date.now() + this.sessionTtlMs);

    await this.prisma.session.create({
      data: {
        subjectType: SessionSubjectType.TEAM,
        teamId: params.teamId,
        teamMemberId: params.teamMemberId ?? null,
        tokenHash,
        expiresAt,
        ipAddress: params.ipAddress?.slice(0, 64),
        userAgent: params.userAgent?.slice(0, 512),
      },
    });

    return { rawToken, csrfToken, expiresAt };
  }

  async createAdminSession(params: {
    adminId: string;
    priorRawToken?: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{ rawToken: string; csrfToken: string; expiresAt: Date }> {
    if (params.priorRawToken) {
      await this.revokeByRawToken(params.priorRawToken);
    }

    const rawToken = this.generateRawToken();
    const tokenHash = this.hashToken(rawToken);
    const csrfToken = this.deriveCsrfToken(tokenHash);
    const expiresAt = new Date(Date.now() + this.sessionTtlMs);

    await this.prisma.session.create({
      data: {
        subjectType: SessionSubjectType.ADMIN,
        adminId: params.adminId,
        tokenHash,
        expiresAt,
        ipAddress: params.ipAddress?.slice(0, 64),
        userAgent: params.userAgent?.slice(0, 512),
      },
    });

    return { rawToken, csrfToken, expiresAt };
  }

  async validateTeamSession(rawToken: string): Promise<ValidatedTeamSession | null> {
    if (!rawToken || rawToken.length < 32 || rawToken.length > 256) {
      return null;
    }

    const tokenHash = this.hashToken(rawToken);
    const cached = this.teamSessionCache.get(tokenHash);
    if (cached && cached.expiresAt > Date.now()) {
      this.cacheHits++;
      return cached.value;
    }
    this.cacheMisses++;

    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        subjectType: true,
        teamMemberId: true,
        expiresAt: true,
        revokedAt: true,
        team: {
          select: {
            id: true,
            eventId: true,
            teamName: true,
            teamCode: true,
            status: true,
            currentClueOrder: true,
            score: true,
            startedAt: true,
            completedAt: true,
            _count: { select: { solves: true } },
          },
        },
        teamMember: {
          select: {
            id: true,
            fullName: true,
            email: true,
            isCreator: true,
            status: true,
            registeredAt: true,
          },
        },
      },
    });

    if (
      !session ||
      session.subjectType !== SessionSubjectType.TEAM ||
      !session.team ||
      session.revokedAt !== null ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      return null;
    }

    if (
      session.teamMemberId &&
      (!session.teamMember || session.teamMember.status !== TeamMemberStatus.ACTIVE)
    ) {
      return null;
    }

    const { _count, ...teamFields } = session.team;
    const validated: ValidatedTeamSession = {
      sessionId: session.id,
      team: {
        ...teamFields,
        solvedCount: _count.solves,
      },
      member: session.teamMember ?? undefined,
    };

    if (this.teamSessionCache.size >= SessionService.SESSION_CACHE_MAX_ENTRIES) {
      const oldestKey = this.teamSessionCache.keys().next().value;
      if (oldestKey) this.teamSessionCache.delete(oldestKey);
    }
    this.teamSessionCache.set(tokenHash, {
      value: validated,
      expiresAt: Date.now() + SessionService.SESSION_CACHE_TTL_MS,
    });

    return validated;
  }

  async validateAdminSession(rawToken: string): Promise<ValidatedAdminSession | null> {
    if (!rawToken || rawToken.length < 32 || rawToken.length > 256) {
      return null;
    }

    const tokenHash = this.hashToken(rawToken);
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        subjectType: true,
        expiresAt: true,
        revokedAt: true,
        admin: {
          select: {
            id: true,
            username: true,
            isActive: true,
            lastLoginAt: true,
          },
        },
      },
    });

    if (
      !session ||
      session.subjectType !== SessionSubjectType.ADMIN ||
      !session.admin ||
      !session.admin.isActive ||
      session.revokedAt !== null ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      return null;
    }

    return {
      sessionId: session.id,
      admin: session.admin,
    };
  }

  async revokeByRawToken(rawToken: string): Promise<void> {
    if (!rawToken) return;
    const tokenHash = this.hashToken(rawToken);
    this.teamSessionCache.delete(tokenHash);
    await this.prisma.session.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeMemberSessions(teamMemberId: string): Promise<void> {
    for (const [k, v] of this.teamSessionCache.entries()) {
      if (v.value.member?.id === teamMemberId) {
        this.teamSessionCache.delete(k);
      }
    }
    await this.prisma.session.updateMany({
      where: { teamMemberId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  invalidateTeamCache(teamId: string): void {
    for (const [k, v] of this.teamSessionCache.entries()) {
      if (v.value.team.id === teamId) {
        this.teamSessionCache.delete(k);
      }
    }
  }

  invalidateMemberCache(memberId: string): void {
    for (const [k, v] of this.teamSessionCache.entries()) {
      if (v.value.member?.id === memberId) {
        this.teamSessionCache.delete(k);
      }
    }
  }

  getCacheStats() {
    return {
      entries: this.teamSessionCache.size,
      maxEntries: SessionService.SESSION_CACHE_MAX_ENTRIES,
      ttlMs: SessionService.SESSION_CACHE_TTL_MS,
      hits: this.cacheHits,
      misses: this.cacheMisses,
    };
  }

  async purgeExpiredSessions(): Promise<number> {
    const result = await this.prisma.session.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: new Date() } },
          { revokedAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
        ],
      },
    });
    return result.count;
  }

  setSessionCookies(
    res: Response,
    cookieName: typeof TEAM_SESSION_COOKIE | typeof ADMIN_SESSION_COOKIE,
    rawToken: string,
    csrfToken: string,
    expiresAt: Date,
  ): void {
    res.cookie(cookieName, rawToken, {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: this.cookieSameSite,
      path: '/api/v1',
      expires: expiresAt,
    });

    const csrfCookieName =
      cookieName === TEAM_SESSION_COOKIE ? TEAM_CSRF_COOKIE : ADMIN_CSRF_COOKIE;

    res.cookie(csrfCookieName, csrfToken, {
      httpOnly: false,
      secure: this.cookieSecure,
      sameSite: this.cookieSameSite,
      path: '/',
      expires: expiresAt,
    });

    // Expose CSRF token in response header so cross-origin SPA deployments (e.g. Cloudflare Pages -> Render/Railway)
    // can supply X-CSRF-Token when document.cookie cannot read third-party cookies.
    res.setHeader('X-CSRF-Token', csrfToken);
  }

  attachCsrfHeaderForToken(res: Response, rawSessionToken?: string): void {
    if (!rawSessionToken) return;
    const csrfToken = this.deriveCsrfToken(this.hashToken(rawSessionToken));
    res.setHeader('X-CSRF-Token', csrfToken);
  }

  clearSessionCookie(
    res: Response,
    cookieName: typeof TEAM_SESSION_COOKIE | typeof ADMIN_SESSION_COOKIE,
  ): void {
    res.clearCookie(cookieName, {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: this.cookieSameSite,
      path: '/api/v1',
    });

    const csrfCookieName =
      cookieName === TEAM_SESSION_COOKIE ? TEAM_CSRF_COOKIE : ADMIN_CSRF_COOKIE;

    res.clearCookie(csrfCookieName, {
      httpOnly: false,
      secure: this.cookieSecure,
      sameSite: this.cookieSameSite,
      path: '/',
    });
  }

  verifyCsrf(
    req: Request,
    csrfCookieName: typeof TEAM_CSRF_COOKIE | typeof ADMIN_CSRF_COOKIE,
    rawSessionToken: string,
  ): boolean {
    const origin = req.header('origin');
    if (origin && origin !== this.frontendOrigin) {
      return false;
    }

    const cookieToken = req.cookies?.[csrfCookieName] as string | undefined;
    const headerToken = req.header(CSRF_HEADER_NAME);
    if (!cookieToken || !headerToken) {
      return false;
    }

    const expectedCsrf = this.deriveCsrfToken(this.hashToken(rawSessionToken));
    const a = Buffer.from(cookieToken, 'utf8');
    const b = Buffer.from(headerToken, 'utf8');
    const c = Buffer.from(expectedCsrf, 'utf8');

    if (a.length !== b.length || a.length !== c.length || a.length === 0) {
      return false;
    }

    return crypto.timingSafeEqual(a, b) && crypto.timingSafeEqual(a, c);
  }
}
