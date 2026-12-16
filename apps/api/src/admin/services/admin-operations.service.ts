import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '@prisma/client';
import {
  AdminAuditLogDto,
  AdminSubmissionDto,
  AuditActorType as SharedAuditActorType,
  CRYPTIX_ERROR_CODES,
  PaginatedResponse,
  SubmissionResultStatus as SharedSubmissionResultStatus,
} from '@cryptix/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { CryptixHttpException } from '../../common/exceptions/cryptix.exception';
import { AdminAuditQueryDto, AdminSubmissionsQueryDto } from '../dto/admin.dto';
import { buildCsvDocument } from '../utils/csv.utils';

export type ExportType =
  | 'team-registration'
  | 'team-progress'
  | 'submissions'
  | 'summary'
  | 'timing-matrix'
  | 'per-question-results';

@Injectable()
export class AdminOperationsService {
  constructor(private readonly prisma: PrismaService) {}

  async listSubmissions(
    query: AdminSubmissionsQueryDto,
  ): Promise<PaginatedResponse<AdminSubmissionDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;
    const skip = (page - 1) * pageSize;

    const submittedAtFilter: Prisma.DateTimeFilter = {};
    if (query.from) {
      const fromDate = new Date(query.from);
      if (!Number.isNaN(fromDate.getTime())) submittedAtFilter.gte = fromDate;
    }
    if (query.to) {
      const toDate = new Date(query.to);
      if (!Number.isNaN(toDate.getTime())) submittedAtFilter.lte = toDate;
    }

    const where: Prisma.SubmissionWhereInput = {
      eventId: query.eventId,
      ...(query.teamId ? { teamId: query.teamId } : {}),
      ...(query.clueId ? { clueId: query.clueId } : {}),
      ...(query.isCorrect !== undefined ? { isCorrect: query.isCorrect } : {}),
      ...(query.requestId ? { requestId: query.requestId } : {}),
      ...(Object.keys(submittedAtFilter).length > 0 ? { submittedAt: submittedAtFilter } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.submission.count({ where }),
      this.prisma.submission.findMany({
        where,
        orderBy: { submittedAt: 'desc' },
        skip,
        take: pageSize,
        select: {
          id: true,
          eventId: true,
          teamId: true,
          clueId: true,
          requestId: true,
          submittedAnswer: true,
          isCorrect: true,
          resultStatus: true,
          submittedAt: true,
          elapsedMilliseconds: true,
          team: { select: { teamName: true, teamCode: true } },
          clue: { select: { order: true, title: true } },
          solve: { select: { awardedPoints: true } },
        },
      }),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        eventId: r.eventId,
        teamId: r.teamId,
        teamName: r.team.teamName,
        teamCode: r.team.teamCode,
        clueId: r.clueId,
        clueOrder: r.clue.order,
        clueTitle: r.clue.title,
        requestId: r.requestId,
        submittedAnswer: r.submittedAnswer,
        isCorrect: r.isCorrect,
        resultStatus: r.resultStatus as unknown as SharedSubmissionResultStatus,
        awardedPoints: r.solve?.awardedPoints ?? 0,
        submittedAt: r.submittedAt.toISOString(),
        elapsedMilliseconds: r.elapsedMilliseconds,
      })),
      total,
      page,
      pageSize,
    };
  }

  async getSubmission(submissionId: string): Promise<AdminSubmissionDto> {
    const r = await this.prisma.submission.findUnique({
      where: { id: submissionId },
      select: {
        id: true,
        eventId: true,
        teamId: true,
        clueId: true,
        requestId: true,
        submittedAnswer: true,
        isCorrect: true,
        resultStatus: true,
        submittedAt: true,
        elapsedMilliseconds: true,
        team: { select: { teamName: true, teamCode: true } },
        clue: { select: { order: true, title: true } },
        solve: { select: { awardedPoints: true } },
      },
    });
    if (!r) {
      throw new CryptixHttpException(
        'SUBMISSION_NOT_FOUND',
        'Submission not found',
        HttpStatus.NOT_FOUND,
      );
    }
    return {
      id: r.id,
      eventId: r.eventId,
      teamId: r.teamId,
      teamName: r.team.teamName,
      teamCode: r.team.teamCode,
      clueId: r.clueId,
      clueOrder: r.clue.order,
      clueTitle: r.clue.title,
      requestId: r.requestId,
      submittedAnswer: r.submittedAnswer,
      isCorrect: r.isCorrect,
      resultStatus: r.resultStatus as unknown as SharedSubmissionResultStatus,
      awardedPoints: r.solve?.awardedPoints ?? 0,
      submittedAt: r.submittedAt.toISOString(),
      elapsedMilliseconds: r.elapsedMilliseconds,
    };
  }

  async listAuditLogs(
    query: AdminAuditQueryDto,
  ): Promise<PaginatedResponse<AdminAuditLogDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;
    const skip = (page - 1) * pageSize;

    const where: Prisma.AdminAuditLogWhereInput = {
      ...(query.eventId ? { eventId: query.eventId } : {}),
      ...(query.adminId ? { adminId: query.adminId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.search
        ? {
            OR: [
              { action: { contains: query.search.trim(), mode: 'insensitive' } },
              { targetType: { contains: query.search.trim(), mode: 'insensitive' } },
              { reason: { contains: query.search.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.adminAuditLog.count({ where }),
      this.prisma.adminAuditLog.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        skip,
        take: pageSize,
        include: { admin: { select: { username: true } } },
      }),
    ]);

    return {
      items: rows.map((a) => ({
        id: a.id,
        actorType: a.actorType as unknown as SharedAuditActorType,
        adminId: a.adminId,
        adminUsername: a.admin?.username ?? null,
        eventId: a.eventId,
        action: a.action,
        targetType: a.targetType,
        targetId: a.targetId,
        changes: a.changes,
        reason: a.reason,
        correlationId: a.correlationId,
        occurredAt: a.occurredAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    };
  }

  async exportEventCsv(
    eventId: string,
    type: ExportType,
    adminId: string,
    correlationId?: string,
  ): Promise<{ filename: string; csv: string }> {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, name: true, status: true, durationSeconds: true, expectedClueCount: true },
    });
    if (!event) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
        'Event not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const safeSlug = event.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'event';

    let csv = '';
    if (type === 'team-registration') {
      const teams = await this.prisma.team.findMany({
        where: { eventId },
        orderBy: { teamCode: 'asc' },
        select: {
          teamName: true,
          teamCode: true,
          captainName: true,
          participantCount: true,
          externalRef: true,
          status: true,
          createdAt: true,
        },
      });
      csv = buildCsvDocument(
        ['teamName', 'teamCode', 'captainName', 'participantCount', 'externalRef', 'status', 'createdAt'],
        teams.map((t) => [
          t.teamName,
          t.teamCode,
          t.captainName,
          t.participantCount,
          t.externalRef,
          t.status,
          t.createdAt.toISOString(),
        ]),
      );
    } else if (type === 'team-progress') {
      const teams = await this.prisma.team.findMany({
        where: { eventId },
        orderBy: [{ score: 'desc' }, { completedAt: 'asc' }, { id: 'asc' }],
        select: {
          teamName: true,
          teamCode: true,
          status: true,
          currentClueOrder: true,
          score: true,
          startedAt: true,
          completedAt: true,
          lastActiveAt: true,
          _count: { select: { solves: true, submissions: true } },
        },
      });
      csv = buildCsvDocument(
        [
          'teamName',
          'teamCode',
          'status',
          'currentClueOrder',
          'solvedCount',
          'score',
          'totalAttempts',
          'startedAt',
          'completedAt',
          'lastActiveAt',
        ],
        teams.map((t) => [
          t.teamName,
          t.teamCode,
          t.status,
          t.currentClueOrder,
          t._count.solves,
          t.score,
          t._count.submissions,
          t.startedAt?.toISOString() ?? '',
          t.completedAt?.toISOString() ?? '',
          t.lastActiveAt?.toISOString() ?? '',
        ]),
      );
    } else if (type === 'submissions') {
      const subs = await this.prisma.submission.findMany({
        where: { eventId },
        orderBy: { submittedAt: 'asc' },
        take: 10000,
        select: {
          id: true,
          requestId: true,
          submittedAnswer: true,
          isCorrect: true,
          resultStatus: true,
          submittedAt: true,
          elapsedMilliseconds: true,
          team: { select: { teamCode: true, teamName: true } },
          clue: { select: { order: true, title: true } },
          solve: { select: { awardedPoints: true } },
        },
      });
      csv = buildCsvDocument(
        [
          'submissionId',
          'requestId',
          'teamCode',
          'teamName',
          'clueOrder',
          'clueTitle',
          'submittedAnswer',
          'isCorrect',
          'resultStatus',
          'awardedPoints',
          'submittedAt',
          'elapsedMilliseconds',
        ],
        subs.map((s) => [
          s.id,
          s.requestId,
          s.team.teamCode,
          s.team.teamName,
          s.clue.order,
          s.clue.title,
          s.submittedAnswer,
          s.isCorrect,
          s.resultStatus,
          s.solve?.awardedPoints ?? 0,
          s.submittedAt.toISOString(),
          s.elapsedMilliseconds,
        ]),
      );
    } else if (type === 'timing-matrix') {
      const [clues, teams, solves, subs] = await Promise.all([
        this.prisma.clue.findMany({ where: { eventId }, orderBy: { order: 'asc' } }),
        this.prisma.team.findMany({
          where: { eventId },
          include: { members: { select: { fullName: true }, orderBy: { registeredAt: 'asc' } } },
          orderBy: [{ score: 'desc' }, { teamCode: 'asc' }],
        }),
        this.prisma.solve.findMany({ where: { eventId } }),
        this.prisma.submission.findMany({ where: { eventId }, orderBy: { submittedAt: 'asc' } }),
      ]);
      const headers = [
        'teamCode',
        'teamName',
        'members',
        'totalScore',
        'solvedCount',
        'cumulativeEffectiveDurationMs',
        ...clues.flatMap((c) => [
          `Q${c.order}_status`,
          `Q${c.order}_points`,
          `Q${c.order}_effectiveSolveMs`,
          `Q${c.order}_attempts`,
        ]),
      ];
      const rows = teams.map((t) => {
        const teamSolves = solves.filter((s) => s.teamId === t.id);
        const teamSubs = subs.filter((s) => s.teamId === t.id);
        const cumMs = teamSolves.reduce(
          (acc, s) => acc + (s.effectiveSolveDurationMs ?? s.elapsedMilliseconds),
          0,
        );
        return [
          t.teamCode,
          t.teamName,
          t.members.map((m) => m.fullName).join('; '),
          t.score,
          teamSolves.length,
          teamSolves.length > 0 ? cumMs : '',
          ...clues.flatMap((c) => {
            const s = teamSolves.find((sv) => sv.clueId === c.id);
            const cSubs = teamSubs.filter((sb) => sb.clueId === c.id);
            const status = s
              ? 'SOLVED'
              : c.releaseStatus === 'LOCKED'
                ? 'UNRELEASED'
                : cSubs.length > 0
                  ? 'UNSOLVED_WITH_ATTEMPTS'
                  : 'UNSOLVED_WITHOUT_ATTEMPTS';
            return [
              status,
              s ? s.awardedPoints : 0,
              s ? (s.effectiveSolveDurationMs ?? s.elapsedMilliseconds) : '',
              cSubs.length,
            ];
          }),
        ];
      });
      csv = buildCsvDocument(headers, rows);
    } else if (type === 'per-question-results') {
      const [clues, teams, solves, subs] = await Promise.all([
        this.prisma.clue.findMany({ where: { eventId }, orderBy: { order: 'asc' } }),
        this.prisma.team.findMany({ where: { eventId }, orderBy: { teamCode: 'asc' } }),
        this.prisma.solve.findMany({ where: { eventId } }),
        this.prisma.submission.findMany({ where: { eventId }, orderBy: { submittedAt: 'asc' } }),
      ]);
      const rows: Array<Array<string | number | boolean | null>> = [];
      for (const t of teams) {
        for (const c of clues) {
          const s = solves.find((sv) => sv.teamId === t.id && sv.clueId === c.id);
          const cSubs = subs.filter((sb) => sb.teamId === t.id && sb.clueId === c.id);
          const status = s
            ? 'SOLVED'
            : c.releaseStatus === 'LOCKED'
              ? 'UNRELEASED'
              : cSubs.length > 0
                ? 'UNSOLVED_WITH_ATTEMPTS'
                : 'UNSOLVED_WITHOUT_ATTEMPTS';
          rows.push([
            t.teamCode,
            t.teamName,
            `Q${c.order}`,
            c.title,
            c.releaseStatus,
            c.releasedAt ? c.releasedAt.toISOString() : '',
            cSubs[0]?.submittedAt.toISOString() ?? '',
            s?.firstCorrectAt.toISOString() ?? '',
            cSubs[cSubs.length - 1]?.submittedAt.toISOString() ?? '',
            c.closedAt ? c.closedAt.toISOString() : '',
            s ? (s.effectiveSolveDurationMs ?? s.elapsedMilliseconds) : '',
            cSubs.length,
            cSubs.filter((sb) => !sb.isCorrect).length,
            status,
            s ? s.awardedPoints : 0,
          ]);
        }
      }
      csv = buildCsvDocument(
        [
          'teamCode',
          'teamName',
          'question',
          'title',
          'releaseStatus',
          'releasedAtUtc',
          'firstSubmissionUtc',
          'firstCorrectUtc',
          'finalSubmissionUtc',
          'closedAtUtc',
          'effectiveSolveDurationMs',
          'totalAttempts',
          'incorrectAttempts',
          'outcome',
          'pointsAwarded',
        ],
        rows,
      );
    } else {
      const [teamCount, subCount, solveCount] = await Promise.all([
        this.prisma.team.count({ where: { eventId } }),
        this.prisma.submission.count({ where: { eventId } }),
        this.prisma.solve.count({ where: { eventId } }),
      ]);
      csv = buildCsvDocument(
        ['eventId', 'eventName', 'status', 'durationSeconds', 'expectedClueCount', 'teamCount', 'submissionCount', 'solveCount'],
        [[event.id, event.name, event.status, event.durationSeconds, event.expectedClueCount, teamCount, subCount, solveCount]],
      );
    }

    await this.prisma.adminAuditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        adminId,
        eventId,
        action: 'DATA_EXPORTED',
        targetType: 'Event',
        targetId: eventId,
        changes: { exportType: type },
        correlationId,
      },
    });

    return {
      filename: `cryptix-${safeSlug}-${type}.csv`,
      csv: `\uFEFF${csv}`,
    };
  }
}
