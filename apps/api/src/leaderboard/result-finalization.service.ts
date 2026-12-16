import { HttpStatus, Injectable } from '@nestjs/common';
import {
  AuditActorType,
  EventStatus,
  Prisma,
  ResultStatus,
} from '@prisma/client';
import {
  CRYPTIX_ERROR_CODES,
  EventResultSummaryDto,
  ParticipantResultResponse,
  QualificationStatus as SharedQualificationStatus,
  ResultStatus as SharedResultStatus,
} from '@cryptix/shared';
import { PrismaService } from '../prisma/prisma.service';
import { CryptixHttpException } from '../common/exceptions/cryptix.exception';
import { buildCsvDocument } from '../admin/utils/csv.utils';
import { LeaderboardService } from './leaderboard.service';
import { RANKING_POLICY_VERSION, RankingService } from './ranking.service';
import { ScoreIntegrityService } from './score-integrity.service';

export type OfficialExportType =
  | 'leaderboard'
  | 'qualified'
  | 'eliminated'
  | 'disqualified'
  | 'challenge-performance'
  | 'summary';

@Injectable()
export class ResultFinalizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scoreIntegrityService: ScoreIntegrityService,
    private readonly rankingService: RankingService,
    private readonly leaderboardService: LeaderboardService,
  ) {}

  private toSummaryDto(
    result: {
      id: string;
      eventId: string;
      rankingPolicyVersion: string;
      qualificationCount: number;
      maximumPossibleScore: number;
      effectiveEndAt: Date;
      finalizedAt: Date;
      status: ResultStatus;
      publishedAt: Date | null;
      publishedByAdmin?: { username: string } | null;
    },
  ): EventResultSummaryDto {
    return {
      id: result.id,
      eventId: result.eventId,
      rankingPolicyVersion: result.rankingPolicyVersion,
      qualificationCount: result.qualificationCount,
      maximumPossibleScore: result.maximumPossibleScore,
      effectiveEndAt: result.effectiveEndAt.toISOString(),
      finalizedAt: result.finalizedAt.toISOString(),
      status: result.status as unknown as SharedResultStatus,
      publishedAt: result.publishedAt ? result.publishedAt.toISOString() : null,
      publishedByUsername: result.publishedByAdmin?.username ?? null,
    };
  }

  async finalizeEventResults(
    eventId: string,
    actor: { actorType: AuditActorType; adminId?: string | null; correlationId?: string },
  ): Promise<EventResultSummaryDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;

        const event = await tx.event.findUnique({ where: { id: eventId } });
        if (!event) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
            'Event not found',
            HttpStatus.NOT_FOUND,
          );
        }

        if (event.status !== EventStatus.FINISHED) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.INVALID_EVENT_TRANSITION,
            `Results can only be finalized after event is FINISHED (current: ${event.status})`,
            HttpStatus.CONFLICT,
          );
        }

        const existingResult = await tx.eventResult.findUnique({
          where: { eventId },
          include: { publishedByAdmin: { select: { username: true } } },
        });
        if (existingResult) {
          return this.toSummaryDto(existingResult);
        }

        const integrity = await this.scoreIntegrityService.verifyEventScoreIntegrity(
          eventId,
          tx,
        );
        if (!integrity.valid) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.SCORE_INTEGRITY_FAILED,
            `Score integrity verification failed (${integrity.issues.length} issue(s))`,
            HttpStatus.CONFLICT,
            { issues: integrity.issues },
          );
        }

        const [maxPossibleScore, rankableTeams] = await Promise.all([
          this.leaderboardService.computeMaximumPossibleScore(eventId, tx),
          this.leaderboardService.loadRankableTeams(eventId, tx),
        ]);

        const ranked = this.rankingService.rankTeams(
          rankableTeams,
          event.qualificationCount,
        );

        const now = new Date();
        const effectiveEndAt = event.completedAt ?? event.endsAt ?? now;

        const eventResult = await tx.eventResult.create({
          data: {
            eventId,
            rankingPolicyVersion: RANKING_POLICY_VERSION,
            qualificationCount: event.qualificationCount,
            maximumPossibleScore: maxPossibleScore,
            effectiveEndAt,
            finalizedAt: now,
            status: ResultStatus.FINALIZED,
            integrityMetadata: {
              checkedAt: integrity.checkedAt,
              teamCount: integrity.teamCount,
              valid: true,
            },
          },
        });

        if (ranked.length > 0) {
          await tx.teamResult.createMany({
            data: ranked.map((r) => ({
              eventResultId: eventResult.id,
              eventId,
              teamId: r.teamId,
              teamNameSnapshot: r.teamName,
              teamCodeSnapshot: r.teamCode,
              finalRank: r.rank,
              finalScore: r.authoritativeScore,
              solvedChallengeCount: r.solvedCount,
              correctAttemptCount: r.correctAttempts,
              incorrectAttemptCount: r.incorrectAttempts,
              lastCorrectSolveAt: r.lastCorrectSolveAt,
              lastCorrectSolveElapsedMs: r.lastCorrectSolveElapsedMs,
              completedAt: r.completedAt,
              completionElapsedMs: r.completionElapsedMs,
              qualificationStatus: r.finalQualificationStatus,
            })),
          });
        }

        await tx.adminAuditLog.create({
          data: {
            actorType: actor.actorType,
            adminId: actor.actorType === AuditActorType.ADMIN ? actor.adminId ?? null : null,
            eventId,
            action: 'RESULTS_FINALIZED',
            targetType: 'EventResult',
            targetId: eventResult.id,
            changes: {
              teamCount: ranked.length,
              qualificationCount: event.qualificationCount,
              maximumPossibleScore: maxPossibleScore,
            },
            correlationId: actor.correlationId,
          },
        });

        const dto = this.toSummaryDto(eventResult);
        await this.leaderboardService.invalidateEventLeaderboard(eventId);
        return dto;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const existing = await this.prisma.eventResult.findUnique({
          where: { eventId },
          include: { publishedByAdmin: { select: { username: true } } },
        });
        if (existing) {
          return this.toSummaryDto(existing);
        }
      }
      throw err;
    }
  }

  async publishEventResults(
    eventId: string,
    adminId: string,
    correlationId?: string,
  ): Promise<EventResultSummaryDto> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;

      const existingResult = await tx.eventResult.findUnique({
        where: { eventId },
        include: { publishedByAdmin: { select: { username: true } } },
      });

      if (!existingResult) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.RESULTS_NOT_FINALIZED,
          'Official results must be finalized before publishing',
          HttpStatus.CONFLICT,
        );
      }

      if (existingResult.status === ResultStatus.PUBLISHED) {
        return this.toSummaryDto(existingResult);
      }

      const integrity = await this.scoreIntegrityService.verifyEventScoreIntegrity(
        eventId,
        tx,
      );
      if (!integrity.valid) {
        throw new CryptixHttpException(
          CRYPTIX_ERROR_CODES.SCORE_INTEGRITY_FAILED,
          'Cannot publish results while score integrity check fails',
          HttpStatus.CONFLICT,
          { issues: integrity.issues },
        );
      }

      const now = new Date();
      const updated = await tx.eventResult.update({
        where: { id: existingResult.id },
        data: {
          status: ResultStatus.PUBLISHED,
          publishedAt: now,
          publishedByAdminId: adminId,
        },
        include: { publishedByAdmin: { select: { username: true } } },
      });

      await tx.adminAuditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          adminId,
          eventId,
          action: 'RESULTS_PUBLISHED',
          targetType: 'EventResult',
          targetId: updated.id,
          changes: { publishedAt: now.toISOString() },
          correlationId,
        },
      });

      const dto = this.toSummaryDto(updated);
      await this.leaderboardService.invalidateEventLeaderboard(eventId);
      return dto;
    });
  }

  async getParticipantResult(
    eventId: string,
    teamId: string,
  ): Promise<ParticipantResultResponse> {
    const [event, team, eventResult] = await Promise.all([
      this.prisma.event.findUnique({
        where: { id: eventId },
        select: { name: true, expectedClueCount: true },
      }),
      this.prisma.team.findUnique({
        where: { id: teamId },
        select: { teamName: true, teamCode: true },
      }),
      this.prisma.eventResult.findUnique({
        where: { eventId },
        select: {
          id: true,
          status: true,
          publishedAt: true,
          maximumPossibleScore: true,
        },
      }),
    ]);

    if (!event || !team) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
        'Team or event not found',
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (!eventResult || eventResult.status !== ResultStatus.PUBLISHED) {
      return {
        published: false,
        eventName: event.name,
        teamName: team.teamName,
        teamCode: team.teamCode,
      };
    }

    const teamResult = await this.prisma.teamResult.findUnique({
      where: { eventId_teamId: { eventId, teamId } },
    });

    if (!teamResult) {
      return {
        published: false,
        eventName: event.name,
        teamName: team.teamName,
        teamCode: team.teamCode,
      };
    }

    return {
      published: true,
      eventName: event.name,
      teamName: teamResult.teamNameSnapshot,
      teamCode: teamResult.teamCodeSnapshot,
      resultStatus: eventResult.status as unknown as SharedResultStatus,
      publishedAt: eventResult.publishedAt ? eventResult.publishedAt.toISOString() : null,
      finalRank: teamResult.finalRank,
      finalScore: teamResult.finalScore,
      maximumPossibleScore: eventResult.maximumPossibleScore,
      solvedChallengeCount: teamResult.solvedChallengeCount,
      totalChallenges: event.expectedClueCount,
      qualificationStatus:
        teamResult.qualificationStatus as unknown as SharedQualificationStatus,
      completionElapsedMs: teamResult.completionElapsedMs,
      lastCorrectSolveElapsedMs: teamResult.lastCorrectSolveElapsedMs,
    };
  }

  async exportOfficialResultsCsv(
    eventId: string,
    type: OfficialExportType,
    adminId: string,
    correlationId?: string,
  ): Promise<{ filename: string; csv: string }> {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: {
        result: {
          include: {
            teamResults: {
              orderBy: [{ finalRank: 'asc' }, { teamCodeSnapshot: 'asc' }],
            },
          },
        },
      },
    });

    if (!event) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
        'Event not found',
        HttpStatus.NOT_FOUND,
      );
    }

    if (!event.result) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.RESULTS_NOT_FINALIZED,
        'Official results must be finalized before exporting official reports',
        HttpStatus.CONFLICT,
      );
    }

    const safeSlug =
      event.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40) || 'event';

    let csv = '';

    if (
      type === 'leaderboard' ||
      type === 'qualified' ||
      type === 'eliminated' ||
      type === 'disqualified'
    ) {
      let rows = event.result.teamResults;
      if (type === 'qualified') {
        rows = rows.filter((r) => r.qualificationStatus === 'QUALIFIED');
      } else if (type === 'eliminated') {
        rows = rows.filter((r) => r.qualificationStatus === 'ELIMINATED');
      } else if (type === 'disqualified') {
        rows = rows.filter((r) => r.qualificationStatus === 'DISQUALIFIED');
      }

      csv = buildCsvDocument(
        [
          'finalRank',
          'teamName',
          'teamCode',
          'finalScore',
          'maximumPossibleScore',
          'solvedChallenges',
          'correctAttempts',
          'incorrectAttempts',
          'lastCorrectSolveAt',
          'activeElapsedMs',
          'completedAt',
          'qualificationStatus',
        ],
        rows.map((r) => [
          r.finalRank ?? '',
          r.teamNameSnapshot,
          r.teamCodeSnapshot,
          r.finalScore,
          event.result!.maximumPossibleScore,
          r.solvedChallengeCount,
          r.correctAttemptCount,
          r.incorrectAttemptCount,
          r.lastCorrectSolveAt?.toISOString() ?? '',
          r.lastCorrectSolveElapsedMs ?? '',
          r.completedAt?.toISOString() ?? '',
          r.qualificationStatus,
        ]),
      );
    } else if (type === 'challenge-performance') {
      const solves = await this.prisma.solve.findMany({
        where: { eventId },
        orderBy: [{ teamId: 'asc' }, { clue: { order: 'asc' } }],
        select: {
          teamId: true,
          awardedPoints: true,
          firstCorrectAt: true,
          elapsedMilliseconds: true,
          team: { select: { teamCode: true, teamName: true } },
          clue: { select: { order: true, title: true } },
        },
      });

      const prevElapsedByTeam = new Map<string, number>();
      const rows = solves.map((s) => {
        const prev = prevElapsedByTeam.get(s.teamId) ?? 0;
        const durationMs = Math.max(0, s.elapsedMilliseconds - prev);
        prevElapsedByTeam.set(s.teamId, s.elapsedMilliseconds);
        return [
          s.team.teamCode,
          s.team.teamName,
          s.clue.order,
          s.clue.title,
          s.awardedPoints,
          s.firstCorrectAt.toISOString(),
          s.elapsedMilliseconds,
          durationMs,
        ];
      });

      csv = buildCsvDocument(
        [
          'teamCode',
          'teamName',
          'clueOrder',
          'clueTitle',
          'awardedPoints',
          'solvedAt',
          'globalActiveElapsedMs',
          'challengeDurationMs',
        ],
        rows,
      );
    } else {
      const total = event.result.teamResults.length;
      const qualified = event.result.teamResults.filter(
        (r) => r.qualificationStatus === 'QUALIFIED',
      ).length;
      const eliminated = event.result.teamResults.filter(
        (r) => r.qualificationStatus === 'ELIMINATED',
      ).length;
      const disqualified = event.result.teamResults.filter(
        (r) => r.qualificationStatus === 'DISQUALIFIED',
      ).length;

      csv = buildCsvDocument(
        [
          'eventId',
          'eventName',
          'resultStatus',
          'rankingPolicyVersion',
          'qualificationCount',
          'maximumPossibleScore',
          'totalTeams',
          'qualifiedCount',
          'eliminatedCount',
          'disqualifiedCount',
          'finalizedAt',
          'publishedAt',
        ],
        [
          [
            event.id,
            event.name,
            event.result.status,
            event.result.rankingPolicyVersion,
            event.result.qualificationCount,
            event.result.maximumPossibleScore,
            total,
            qualified,
            eliminated,
            disqualified,
            event.result.finalizedAt.toISOString(),
            event.result.publishedAt?.toISOString() ?? '',
          ],
        ],
      );
    }

    await this.prisma.adminAuditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        adminId,
        eventId,
        action: 'OFFICIAL_RESULTS_EXPORTED',
        targetType: 'EventResult',
        targetId: event.result.id,
        changes: { exportType: type },
        correlationId,
      },
    });

    return {
      filename: `cryptix-${safeSlug}-official-${type}.csv`,
      csv: `\uFEFF${csv}`,
    };
  }
}
