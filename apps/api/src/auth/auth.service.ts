import { HttpStatus, Injectable } from '@nestjs/common';
import { EventStatus, TeamMemberStatus, TeamStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import {
  AdminMeResponse,
  CRYPTIX_ERROR_CODES,
  TeamMeResponse,
  TeamMemberStatus as SharedTeamMemberStatus,
  TeamStatus as SharedTeamStatus,
} from '@cryptix/shared';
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
    if (dto.email && dto.password) {
      return this.loginMember(dto.email, dto.password, dto.eventId, meta);
    }

    if (!dto.teamCode || !dto.credential) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.VALIDATION_ERROR,
        'Provide either email and password or teamCode and credential',
        HttpStatus.BAD_REQUEST,
      );
    }

    const normalizedCode = dto.teamCode.trim().toUpperCase();

    const team = await this.resolveTeamForLogin(normalizedCode, dto.eventId);
    if (!team) {
      await this.argon2Limiter
        .run(() => argon2.verify(DUMMY_ARGON2_HASH, dto.credential!))
        .catch(() => false);
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
        'Invalid team code or credential',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const validCredential = await this.argon2Limiter
      .run(() => argon2.verify(team.credentialHash, dto.credential!))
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

  private async loginMember(
    rawEmail: string,
    password: string,
    eventId: string | undefined,
    meta: { priorRawToken?: string; ipAddress?: string; userAgent?: string },
  ): Promise<{
    team: TeamMeResponse;
    rawToken: string;
    csrfToken: string;
    expiresAt: Date;
  }> {
    const email = rawEmail.trim().toLowerCase();
    const member = await this.resolveMemberForLogin(email, eventId);

    if (!member) {
      await this.argon2Limiter
        .run(() => argon2.verify(DUMMY_ARGON2_HASH, password))
        .catch(() => false);
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
        'Invalid email or password',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const validPassword = await this.argon2Limiter
      .run(() => argon2.verify(member.passwordHash, password))
      .catch(() => false);

    if (!validPassword || member.status !== TeamMemberStatus.ACTIVE) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
        'Invalid email or password',
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (member.team.status === TeamStatus.DISQUALIFIED) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_DISQUALIFIED,
        'Team is disqualified from this competition',
        HttpStatus.FORBIDDEN,
      );
    }

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.teamMember.update({
        where: { id: member.id },
        data: { lastLoginAt: now },
      }),
      this.prisma.team.update({
        where: { id: member.team.id },
        data: { lastActiveAt: now },
      }),
    ]);

    const session = await this.sessionService.createTeamSession({
      teamId: member.team.id,
      teamMemberId: member.id,
      priorRawToken: meta.priorRawToken,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      team: this.toTeamMeResponse(member.team, {
        id: member.id,
        fullName: member.fullName,
        email: member.email,
        isCreator: member.isCreator,
        status: member.status,
        registeredAt: member.registeredAt,
      }),
      ...session,
    };
  }

  private async resolveMemberForLogin(email: string, eventId?: string) {
    const memberSelect = {
      id: true,
      eventId: true,
      fullName: true,
      email: true,
      passwordHash: true,
      status: true,
      isCreator: true,
      registeredAt: true,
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
        },
      },
      event: { select: { status: true } },
    } as const;

    if (eventId) {
      return this.prisma.teamMember.findUnique({
        where: { eventId_email: { eventId, email } },
        select: memberSelect,
      });
    }

    const candidates = await this.prisma.teamMember.findMany({
      where: {
        email,
        event: { status: { not: EventStatus.CANCELLED } },
      },
      select: memberSelect,
      orderBy: { registeredAt: 'desc' },
      take: 5,
    });

    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0];

    const active = candidates.filter(
      (c) =>
        c.event.status === EventStatus.READY ||
        c.event.status === EventStatus.LIVE ||
        c.event.status === EventStatus.PAUSED,
    );
    if (active.length === 1) return active[0];

    const openDraft = candidates.filter((c) => c.event.status === EventStatus.DRAFT);
    if (openDraft.length === 1) return openDraft[0];

    return candidates[0];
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

  toTeamMeResponse(
    team: ValidatedTeamSession['team'],
    member?: ValidatedTeamSession['member'],
  ): TeamMeResponse {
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
      ...(member
        ? {
            member: {
              id: member.id,
              fullName: member.fullName,
              email: member.email,
              isCreator: member.isCreator,
              status: member.status as unknown as SharedTeamMemberStatus,
              registeredAt: member.registeredAt.toISOString(),
            },
          }
        : {}),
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
