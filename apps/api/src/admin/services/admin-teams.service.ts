import { HttpStatus, Injectable } from '@nestjs/common';
import {
  AuditActorType,
  EventStatus,
  Prisma,
  TeamStatus,
} from '@prisma/client';
import * as argon2 from 'argon2';
import {
  AdminTeamDto,
  CRYPTIX_ERROR_CODES,
  PaginatedResponse,
  TeamStatus as SharedTeamStatus,
} from '@cryptix/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { SessionService } from '../../auth/session.service';
import { CryptixHttpException } from '../../common/exceptions/cryptix.exception';
import {
  AdminTeamsQueryDto,
  CreateTeamDto,
  UpdateTeamDto,
} from '../dto/admin.dto';
import {
  CsvRowValidationError,
  generateTeamCredential,
  mapWithBoundedConcurrency,
  normalizeTeamCode,
  ParsedTeamCsvRow,
  parseTeamsCsv,
} from '../utils/csv.utils';

export interface OneTimeTeamCredential {
  teamId: string;
  teamName: string;
  teamCode: string;
  credential: string;
}

@Injectable()
export class AdminTeamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessionService: SessionService,
  ) {}

  async listTeams(query: AdminTeamsQueryDto): Promise<PaginatedResponse<AdminTeamDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;
    const skip = (page - 1) * pageSize;

    const where: Prisma.TeamWhereInput = {
      eventId: query.eventId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.minClueOrder ? { currentClueOrder: { gte: query.minClueOrder } } : {}),
      ...(query.search
        ? {
            OR: [
              { teamName: { contains: query.search.trim(), mode: 'insensitive' } },
              { teamCode: { contains: query.search.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const sortBy = query.sortBy ?? 'score';
    const sortDir = query.sortDir ?? 'desc';
    const orderBy: Prisma.TeamOrderByWithRelationInput[] = [
      { [sortBy]: sortDir },
      { id: 'asc' },
    ];

    const [total, teams] = await Promise.all([
      this.prisma.team.count({ where }),
      this.prisma.team.findMany({
        where,
        orderBy,
        skip,
        take: pageSize,
        select: {
          id: true,
          eventId: true,
          teamName: true,
          teamCode: true,
          captainName: true,
          participantCount: true,
          externalRef: true,
          status: true,
          currentClueOrder: true,
          score: true,
          startedAt: true,
          completedAt: true,
          disqualifiedAt: true,
          disqualifiedReason: true,
          lastActiveAt: true,
          createdAt: true,
        },
      }),
    ]);

    const teamIds = teams.map((t) => t.id);
    const [submissionAggs, solveAggs] = teamIds.length
      ? await Promise.all([
          this.prisma.submission.groupBy({
            by: ['teamId', 'isCorrect'],
            where: { teamId: { in: teamIds } },
            _count: { _all: true },
          }),
          this.prisma.solve.groupBy({
            by: ['teamId'],
            where: { teamId: { in: teamIds } },
            _count: { _all: true },
            _max: { firstCorrectAt: true },
          }),
        ])
      : [[], []];

    const correctMap = new Map<string, number>();
    const incorrectMap = new Map<string, number>();
    for (const row of submissionAggs) {
      if (row.isCorrect) correctMap.set(row.teamId, row._count._all);
      else incorrectMap.set(row.teamId, row._count._all);
    }

    const solveMap = new Map<string, { count: number; lastSolveAt: Date | null }>();
    for (const row of solveAggs) {
      solveMap.set(row.teamId, {
        count: row._count._all,
        lastSolveAt: row._max.firstCorrectAt ?? null,
      });
    }

    const items: AdminTeamDto[] = teams.map((t) => {
      const correctAttempts = correctMap.get(t.id) ?? 0;
      const incorrectAttempts = incorrectMap.get(t.id) ?? 0;
      const solveInfo = solveMap.get(t.id);
      return {
        id: t.id,
        eventId: t.eventId,
        teamName: t.teamName,
        teamCode: t.teamCode,
        captainName: t.captainName,
        participantCount: t.participantCount,
        externalRef: t.externalRef,
        status: t.status as unknown as SharedTeamStatus,
        currentClueOrder: t.currentClueOrder,
        solvedCount: solveInfo?.count ?? 0,
        score: t.score,
        totalAttempts: correctAttempts + incorrectAttempts,
        correctAttempts,
        incorrectAttempts,
        startedAt: t.startedAt ? t.startedAt.toISOString() : null,
        completedAt: t.completedAt ? t.completedAt.toISOString() : null,
        disqualifiedAt: t.disqualifiedAt ? t.disqualifiedAt.toISOString() : null,
        disqualifiedReason: t.disqualifiedReason,
        lastActiveAt: t.lastActiveAt ? t.lastActiveAt.toISOString() : null,
        lastCorrectSolveAt: solveInfo?.lastSolveAt
          ? solveInfo.lastSolveAt.toISOString()
          : null,
        createdAt: t.createdAt.toISOString(),
      };
    });

    return { items, total, page, pageSize };
  }

  async getTeamDetail(teamId: string) {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: {
        id: true,
        eventId: true,
        teamName: true,
        teamCode: true,
        captainName: true,
        participantCount: true,
        externalRef: true,
        status: true,
        currentClueOrder: true,
        score: true,
        startedAt: true,
        completedAt: true,
        disqualifiedAt: true,
        disqualifiedReason: true,
        lastActiveAt: true,
        createdAt: true,
        solves: {
          orderBy: { firstCorrectAt: 'asc' },
          select: {
            id: true,
            clueId: true,
            awardedPoints: true,
            firstCorrectAt: true,
            elapsedMilliseconds: true,
            clue: { select: { order: true, title: true } },
          },
        },
        submissions: {
          orderBy: { submittedAt: 'desc' },
          take: 100,
          select: {
            id: true,
            clueId: true,
            requestId: true,
            submittedAnswer: true,
            isCorrect: true,
            resultStatus: true,
            submittedAt: true,
            elapsedMilliseconds: true,
            clue: { select: { order: true, title: true } },
          },
        },
      },
    });

    if (!team) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_NOT_FOUND,
        'Team not found',
        HttpStatus.NOT_FOUND,
      );
    }

    return team;
  }

  async createTeam(
    dto: CreateTeamDto,
    adminId: string,
    correlationId?: string,
  ): Promise<{ team: AdminTeamDto; oneTimeCredential: string }> {
    const teamCode = normalizeTeamCode(dto.teamCode);
    const rawCredential = generateTeamCredential();
    const credentialHash = await argon2.hash(rawCredential, { type: argon2.argon2id });

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${dto.eventId}::uuid FOR UPDATE`;
        const event = await tx.event.findUnique({ where: { id: dto.eventId } });
        if (!event) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
            'Event not found',
            HttpStatus.NOT_FOUND,
          );
        }
        if (event.status !== EventStatus.DRAFT && event.status !== EventStatus.READY) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.EVENT_CONFIGURATION_LOCKED,
            `Cannot register teams once event is ${event.status}`,
            HttpStatus.CONFLICT,
          );
        }

        const team = await tx.team.create({
          data: {
            eventId: dto.eventId,
            teamName: dto.teamName.trim(),
            teamCode,
            captainName: dto.captainName?.trim() ?? null,
            participantCount: dto.participantCount ?? null,
            externalRef: dto.externalRef?.trim() ?? null,
            credentialHash,
            status: TeamStatus.REGISTERED,
          },
        });

        await tx.adminAuditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            adminId,
            eventId: dto.eventId,
            action: 'TEAM_CREATED',
            targetType: 'Team',
            targetId: team.id,
            changes: { teamCode: team.teamCode, teamName: team.teamName },
            correlationId,
          },
        });

        return team;
      });

      return {
        team: {
          id: created.id,
          eventId: created.eventId,
          teamName: created.teamName,
          teamCode: created.teamCode,
          captainName: created.captainName,
          participantCount: created.participantCount,
          externalRef: created.externalRef,
          status: created.status as unknown as SharedTeamStatus,
          currentClueOrder: created.currentClueOrder,
          solvedCount: 0,
          score: created.score,
          totalAttempts: 0,
          correctAttempts: 0,
          incorrectAttempts: 0,
          startedAt: null,
          completedAt: null,
          disqualifiedAt: null,
          disqualifiedReason: null,
          lastActiveAt: null,
          lastCorrectSolveAt: null,
          createdAt: created.createdAt.toISOString(),
        },
        oneTimeCredential: rawCredential,
      };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.DUPLICATE_TEAM_CODE,
          `Team code "${teamCode}" already exists in this event`,
          HttpStatus.CONFLICT,
        );
      }
      throw err;
    }
  }

  async updateTeam(
    teamId: string,
    dto: UpdateTeamDto,
    adminId: string,
    correlationId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const team = await tx.team.findUnique({ where: { id: teamId } });
      if (!team) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.TEAM_NOT_FOUND,
          'Team not found',
          HttpStatus.NOT_FOUND,
        );
      }
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${team.eventId}::uuid FOR UPDATE`;
      const event = await tx.event.findUnique({ where: { id: team.eventId } });
      if (!event || (event.status !== EventStatus.DRAFT && event.status !== EventStatus.READY)) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_CONFIGURATION_LOCKED,
          'Team configuration is locked after event start',
          HttpStatus.CONFLICT,
        );
      }

      const updated = await tx.team.update({
        where: { id: teamId },
        data: {
          ...(dto.teamName !== undefined ? { teamName: dto.teamName.trim() } : {}),
          ...(dto.captainName !== undefined ? { captainName: dto.captainName.trim() } : {}),
          ...(dto.participantCount !== undefined ? { participantCount: dto.participantCount } : {}),
          ...(dto.externalRef !== undefined ? { externalRef: dto.externalRef.trim() } : {}),
        },
        select: {
          id: true,
          eventId: true,
          teamName: true,
          teamCode: true,
          captainName: true,
          participantCount: true,
          externalRef: true,
          status: true,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId: team.eventId,
          action: 'TEAM_UPDATED',
          targetType: 'Team',
          targetId: teamId,
          changes: { updatedFields: Object.keys(dto) },
          correlationId,
        },
      });

      return updated;
    });
  }

  async validateImport(
    eventId: string,
    csvContent: string,
  ): Promise<{
    valid: boolean;
    totalRows: number;
    validRows: ParsedTeamCsvRow[];
    errors: CsvRowValidationError[];
  }> {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, status: true },
    });
    if (!event) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
        'Event not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const parsed = parseTeamsCsv(csvContent);
    const errors = [...parsed.errors];

    if (event.status !== EventStatus.DRAFT && event.status !== EventStatus.READY) {
      errors.push({
        rowNumber: 0,
        message: `Cannot import teams when event is ${event.status}`,
      });
    }

    if (parsed.validRows.length > 0) {
      const existingTeams = await this.prisma.team.findMany({
        where: {
          eventId,
          teamCode: { in: parsed.validRows.map((r) => r.teamCode) },
        },
        select: { teamCode: true },
      });
      const existingSet = new Set(existingTeams.map((t) => t.teamCode));
      for (const row of parsed.validRows) {
        if (existingSet.has(row.teamCode)) {
          errors.push({
            rowNumber: row.rowNumber,
            teamCode: row.teamCode,
            message: `Team code "${row.teamCode}" already exists in this event`,
          });
        }
      }
    }

    const invalidRowNums = new Set(errors.map((e) => e.rowNumber));
    const finalValidRows = parsed.validRows.filter((r) => !invalidRowNums.has(r.rowNumber));

    return {
      valid: errors.length === 0 && finalValidRows.length > 0,
      totalRows: parsed.totalRows,
      validRows: finalValidRows,
      errors,
    };
  }

  async importTeams(
    eventId: string,
    csvContent: string,
    adminId: string,
    correlationId?: string,
  ): Promise<{ importedCount: number; credentials: OneTimeTeamCredential[] }> {
    const validation = await this.validateImport(eventId, csvContent);
    if (!validation.valid) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.INVALID_TEAM_IMPORT,
        'CSV import validation failed; no teams were created',
        HttpStatus.BAD_REQUEST,
        { errors: validation.errors },
      );
    }

    // Hash credentials with bounded concurrency OUTSIDE the database transaction
    const prepared = await mapWithBoundedConcurrency(
      validation.validRows,
      4,
      async (row) => {
        const rawCredential = generateTeamCredential();
        const credentialHash = await argon2.hash(rawCredential, {
          type: argon2.argon2id,
        });
        return { row, rawCredential, credentialHash };
      },
    );

    try {
      const credentials = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
        const event = await tx.event.findUnique({ where: { id: eventId } });
        if (!event) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
            'Event not found',
            HttpStatus.NOT_FOUND,
          );
        }
        if (event.status !== EventStatus.DRAFT && event.status !== EventStatus.READY) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.EVENT_CONFIGURATION_LOCKED,
            `Cannot import teams once event is ${event.status}`,
            HttpStatus.CONFLICT,
          );
        }

        const out: OneTimeTeamCredential[] = [];
        for (const item of prepared) {
          const team = await tx.team.create({
            data: {
              eventId,
              teamName: item.row.teamName,
              teamCode: item.row.teamCode,
              captainName: item.row.captainName ?? null,
              participantCount: item.row.participantCount ?? null,
              externalRef: item.row.externalRef ?? null,
              credentialHash: item.credentialHash,
              status: TeamStatus.REGISTERED,
            },
            select: { id: true, teamName: true, teamCode: true },
          });
          out.push({
            teamId: team.id,
            teamName: team.teamName,
            teamCode: team.teamCode,
            credential: item.rawCredential,
          });
        }

        await tx.adminAuditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            adminId,
            eventId,
            action: 'TEAMS_BULK_IMPORTED',
            targetType: 'Event',
            targetId: eventId,
            changes: { importedCount: out.length },
            correlationId,
          },
        });

        return out;
      });

      return { importedCount: credentials.length, credentials };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.DUPLICATE_TEAM_CODE,
          'Concurrent import conflict: one or more team codes already exist',
          HttpStatus.CONFLICT,
        );
      }
      throw err;
    }
  }

  async resetCredential(
    teamId: string,
    reason: string,
    adminId: string,
    correlationId?: string,
  ): Promise<{ teamId: string; teamCode: string; oneTimeCredential: string }> {
    const rawCredential = generateTeamCredential();
    const credentialHash = await argon2.hash(rawCredential, { type: argon2.argon2id });
    const now = new Date();

    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: { id: true, eventId: true, teamCode: true },
    });
    if (!team) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_NOT_FOUND,
        'Team not found',
        HttpStatus.NOT_FOUND,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${team.eventId}::uuid FOR SHARE`;
      await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${teamId}::uuid FOR UPDATE`;

      await tx.team.update({
        where: { id: teamId },
        data: { credentialHash },
      });

      await tx.session.updateMany({
        where: { teamId, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId: team.eventId,
          action: 'TEAM_CREDENTIAL_RESET',
          targetType: 'Team',
          targetId: teamId,
          changes: { teamCode: team.teamCode, sessionsRevoked: true },
          reason,
          correlationId,
        },
      });
    });

    this.sessionService.invalidateTeamCache(teamId);

    return {
      teamId: team.id,
      teamCode: team.teamCode,
      oneTimeCredential: rawCredential,
    };
  }

  async revokeSessions(
    teamId: string,
    reason: string,
    adminId: string,
    correlationId?: string,
  ): Promise<{ teamId: string; revokedCount: number }> {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: { id: true, eventId: true, teamCode: true },
    });
    if (!team) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_NOT_FOUND,
        'Team not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const now = new Date();
    const revokedCount = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${teamId}::uuid FOR UPDATE`;

      const res = await tx.session.updateMany({
        where: { teamId, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId: team.eventId,
          action: 'TEAM_SESSIONS_REVOKED',
          targetType: 'Team',
          targetId: teamId,
          changes: { teamCode: team.teamCode, revokedCount: res.count },
          reason,
          correlationId,
        },
      });

      return res.count;
    });

    this.sessionService.invalidateTeamCache(teamId);
    return { teamId, revokedCount };
  }

  async disqualifyTeam(
    teamId: string,
    reason: string,
    adminId: string,
    correlationId?: string,
  ): Promise<{ teamId: string; status: SharedTeamStatus }> {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: { id: true, eventId: true, teamCode: true, status: true },
    });
    if (!team) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_NOT_FOUND,
        'Team not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      // Preserve event-before-team lock ordering
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${team.eventId}::uuid FOR SHARE`;
      await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${teamId}::uuid FOR UPDATE`;

      const existingResult = await tx.eventResult.findUnique({
        where: { eventId: team.eventId },
        select: { id: true },
      });
      if (existingResult) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.EVENT_ALREADY_FINISHED,
          'Cannot disqualify a team after official results have been finalized',
          HttpStatus.CONFLICT,
        );
      }

      const fresh = await tx.team.findUnique({ where: { id: teamId } });
      if (!fresh) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.TEAM_NOT_FOUND,
          'Team not found',
          HttpStatus.NOT_FOUND,
        );
      }

      if (fresh.status === TeamStatus.DISQUALIFIED) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.TEAM_DISQUALIFIED,
          'Team is already disqualified',
          HttpStatus.CONFLICT,
        );
      }

      await tx.team.update({
        where: { id: teamId },
        data: {
          status: TeamStatus.DISQUALIFIED,
          disqualifiedAt: now,
          disqualifiedReason: reason,
        },
      });

      await tx.session.updateMany({
        where: { teamId, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId: team.eventId,
          action: 'TEAM_DISQUALIFIED',
          targetType: 'Team',
          targetId: teamId,
          changes: { teamCode: team.teamCode, previousStatus: fresh.status },
          reason,
          correlationId,
        },
      });
    });

    this.sessionService.invalidateTeamCache(teamId);
    return { teamId, status: SharedTeamStatus.DISQUALIFIED };
  }
}
