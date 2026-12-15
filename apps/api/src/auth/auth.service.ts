import { HttpStatus, Injectable } from '@nestjs/common';
import { EventStatus, TeamStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { AdminMeResponse, CRYPTIX_ERROR_CODES, TeamMeResponse, TeamStatus as SharedTeamStatus } from '@cryptix/shared';
import { PrismaService } from '../prisma/prisma.service';
import { CryptixHttpException } from '../common/exceptions/cryptix.exception';
import { SessionService, ValidatedAdminSession, ValidatedTeamSession } from './session.service';
import { Argon2LimiterService } from './argon2-limiter.service';
import { AdminLoginDto, TeamLoginDto } from './dto/auth.dto';

// Dummy Argon2id hash used to equalize timing when a teamCode or username does not exist
const DUMMY_ARGON2_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHR2YWx1ZTEyMw$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessionService: SessionService,
    private readonly argon2Limiter: Argon2LimiterService,
  ) {}

  async loginTeam(
    dto: TeamLoginDto,
    meta: { priorRawToken?: string; ipAddress?: string; userAgent?: string },
  ): Promise<{
    team: TeamMeResponse;
    rawToken: string;
    csrfToken: string;
    expiresAt: Date;
  }> {
    const normalizedCode = dto.teamCode.trim().toUpperCase();

    const team = await this.resolveTeamForLogin(normalizedCode, dto.eventId);
    if (!team) {
      await this.argon2Limiter
        .run(() => argon2.verify(DUMMY_ARGON2_HASH, dto.credential))
        .catch(() => false);
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
        'Invalid team code or credential',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const validCredential = await this.argon2Limiter
      .run(() => argon2.verify(team.credentialHash, dto.credential))
      .catch(() => false);

    if (!validCredential) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
        'Invalid team code or credential',
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (team.status === TeamStatus.DISQUALIFIED) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_DISQUALIFIED,
        'Team is disqualified from this competition',
        HttpStatus.FORBIDDEN,
      );
    }

    await this.prisma.team.update({
      where: { id: team.id },
      data: { lastActiveAt: new Date() },
    });

    const session = await this.sessionService.createTeamSession({
      teamId: team.id,
      priorRawToken: meta.priorRawToken,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      team: this.toTeamMeResponse(team),
      ...session,
    };
  }

  private async resolveTeamForLogin(teamCode: string, eventId?: string) {
    if (eventId) {
      return this.prisma.team.findUnique({
        where: { eventId_teamCode: { eventId, teamCode } },
        select: {
          id: true,
          eventId: true,
          teamName: true,
          teamCode: true,
          credentialHash: true,
          status: true,
          currentClueOrder: true,
          score: true,
          startedAt: true,
          completedAt: true,
        },
      });
    }

    const candidates = await this.prisma.team.findMany({
      where: {
        teamCode,
        event: {
          status: { not: EventStatus.CANCELLED },
        },
      },
      select: {
        id: true,
        eventId: true,
        teamName: true,
        teamCode: true,
        credentialHash: true,
        status: true,
        currentClueOrder: true,
        score: true,
        startedAt: true,
        completedAt: true,
        event: { select: { status: true } },
      },
      take: 5,
    });

    if (candidates.length === 0) {
      return null;
    }

    if (candidates.length === 1) {
      return candidates[0];
    }

    // Prefer a single LIVE/READY/PAUSED event if multiple historical events share the code
    const activeMatches = candidates.filter((c) =>
      c.event.status === EventStatus.READY ||
      c.event.status === EventStatus.LIVE ||
      c.event.status === EventStatus.PAUSED,
    );

    if (activeMatches.length === 1) {
      return activeMatches[0];
    }

    throw new CryptixHttpException(
      CRYPTIX_ERROR_CODES.VALIDATION_ERROR,
      'Ambiguous team code across multiple events; please specify eventId',
      HttpStatus.BAD_REQUEST,
    );
  }

  async loginAdmin(
    dto: AdminLoginDto,
    meta: { priorRawToken?: string; ipAddress?: string; userAgent?: string },
  ): Promise<{
    admin: AdminMeResponse;
    rawToken: string;
    csrfToken: string;
    expiresAt: Date;
  }> {
    const username = dto.username.trim();
    const admin = await this.prisma.adminUser.findUnique({
      where: { username },
      select: {
        id: true,
        username: true,
        passwordHash: true,
        isActive: true,
        lastLoginAt: true,
      },
    });

    if (!admin) {
      await argon2.verify(DUMMY_ARGON2_HASH, dto.password).catch(() => false);
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
        'Invalid administrator credentials',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const validPassword = await argon2
      .verify(admin.passwordHash, dto.password)
      .catch(() => false);

    if (!validPassword || !admin.isActive) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
        'Invalid administrator credentials',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const updated = await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
      select: {
        id: true,
        username: true,
        isActive: true,
        lastLoginAt: true,
      },
    });

    const session = await this.sessionService.createAdminSession({
      adminId: admin.id,
      priorRawToken: meta.priorRawToken,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      admin: this.toAdminMeResponse(updated),
      ...session,
    };
  }

  toTeamMeResponse(team: ValidatedTeamSession['team']): TeamMeResponse {
    return {
      id: team.id,
      eventId: team.eventId,
      teamName: team.teamName,
      teamCode: team.teamCode,
      status: team.status as unknown as SharedTeamStatus,
      currentClueOrder: team.currentClueOrder,
      score: team.score,
      startedAt: team.startedAt ? team.startedAt.toISOString() : null,
      completedAt: team.completedAt ? team.completedAt.toISOString() : null,
    };
  }

  toAdminMeResponse(admin: ValidatedAdminSession['admin']): AdminMeResponse {
    return {
      id: admin.id,
      username: admin.username,
      isActive: admin.isActive,
      lastLoginAt: admin.lastLoginAt ? admin.lastLoginAt.toISOString() : null,
    };
  }
}
