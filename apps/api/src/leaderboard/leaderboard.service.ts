import { HttpStatus, Injectable } from '@nestjs/common';
import { ClueStatus, Prisma, ResultStatus, TeamStatus } from '@prisma/client';
import {
  AdminLeaderboardResponse,
  CRYPTIX_ERROR_CODES,
  EventResultSummaryDto,
  EventStatus as SharedEventStatus,
  LeaderboardEntryDto,
  ProvisionalQualificationStatus,
  ResultStatus as SharedResultStatus,
  TeamStatus as SharedTeamStatus,
} from '@cryptix/shared';
import { PrismaService } from '../prisma/prisma.service';
import { SharedCacheService } from '../common/cache/shared-cache.service';
import { CryptixHttpException } from '../common/exceptions/cryptix.exception';
import { CompetitionClockService } from '../events/competition-clock.service';
import {
  RankableTeamInput,
  RANKING_POLICY_DESCRIPTION,
  RankingService,
} from './ranking.service';

export interface LeaderboardQueryOptions {
  search?: string;
  teamStatus?: TeamStatus;
  qualificationStatus?: string;
  page?: number;
  pageSize?: number;
}

@Injectable()
export class LeaderboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clockService: CompetitionClockService,
    private readonly rankingService: RankingService,
    private readonly cache: SharedCacheService,
  ) {}

  async invalidateEventLeaderboard(eventId: string): Promise<void> {
    await this.cache.del(`cryptix:leaderboard:${eventId}`);
  }

  async computeMaximumPossibleScore(
    eventId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    const client = tx ?? this.prisma;
    const agg = await client.clue.aggregate({
      where: { eventId, status: ClueStatus.PUBLISHED },
      _sum: { points: true },
    });
    return agg._sum.points ?? 0;
  }

  async loadRankableTeams(
    eventId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<RankableTeamInput[]> {
    const client = tx ?? this.prisma;
    const [teams, solves, submissionAggs] = await Promise.all([
      client.team.findMany({
        where: { eventId },
        select: {
          id: true,
          teamName: true,
          teamCode: true,
          status: true,
          currentClueOrder: true,
          completedAt: true,
        },
      }),
      client.solve.findMany({
        where: { eventId },
        orderBy: [{ firstCorrectAt: 'desc' }],
        select: {
          teamId: true,
          awardedPoints: true,
          firstCorrectAt: true,
          elapsedMilliseconds: true,
          effectiveSolveDurationMs: true,
        },
      }),
      client.submission.groupBy({
        by: ['teamId', 'isCorrect'],
        where: { eventId },
        _count: { _all: true },
      }),
    ]);

    const solveMap = new Map<
      string,
      {
        score: number;
        count: number;
        lastAt: Date | null;
        lastElapsedMs: number | null;
      }
    >();

    for (const s of solves) {
      const solveDuration = s.effectiveSolveDurationMs ?? s.elapsedMilliseconds;
      const existing = solveMap.get(s.teamId);
      if (!existing) {
        solveMap.set(s.teamId, {
          score: s.awardedPoints,
          count: 1,
          lastAt: s.firstCorrectAt,
          lastElapsedMs: solveDuration,
        });
      } else {
        existing.score += s.awardedPoints;
        existing.count += 1;
        existing.lastElapsedMs = (existing.lastElapsedMs ?? 0) + solveDuration;
      }
    }

    const attemptMap = new Map<string, { correct: number; incorrect: number }>();
    for (const row of submissionAggs) {
      const entry = attemptMap.get(row.teamId) ?? { correct: 0, incorrect: 0 };
      if (row.isCorrect) entry.correct = row._count._all;
      else entry.incorrect = row._count._all;
      attemptMap.set(row.teamId, entry);
    }

    return teams.map((t) => {
      const sInfo = solveMap.get(t.id);
      const aInfo = attemptMap.get(t.id) ?? { correct: 0, incorrect: 0 };
      return {
        teamId: t.id,
        teamName: t.teamName,
        teamCode: t.teamCode,
        teamStatus: t.status,
        currentClueOrder: t.currentClueOrder,
        completedAt: t.completedAt,
        authoritativeScore: sInfo?.score ?? 0,
        solvedCount: sInfo?.count ?? 0,
        correctAttempts: aInfo.correct,
        incorrectAttempts: aInfo.incorrect,
        lastCorrectSolveAt: sInfo?.lastAt ?? null,
        lastCorrectSolveElapsedMs: sInfo?.lastElapsedMs ?? null,
        completionElapsedMs:
          t.completedAt && sInfo?.lastElapsedMs !== undefined ? sInfo.lastElapsedMs : null,
      };
    });
  }

  async getAdminLeaderboard(
    eventId: string,
    options: LeaderboardQueryOptions = {},
  ): Promise<AdminLeaderboardResponse> {
    const serverNow = new Date();
    const page = options.page ?? 1;
    const pageSize = options.pageSize ?? 50;

    const snapshot = await this.cache.getOrSet(
      `cryptix:leaderboard:${eventId}`,
      2500,
      async () => {
        const event = await this.prisma.event.findUnique({
          where: { id: eventId },
          include: {
            result: {
              include: {
                publishedByAdmin: { select: { username: true } },
                teamResults: {
                  orderBy: [{ finalRank: 'asc' }, { teamCodeSnapshot: 'asc' }],
                  include: {
                    team: { select: { status: true, currentClueOrder: true } },
                  },
                },
              },
            },
          },
        });

        if (!event) {
          return null;
        }

        const timing = this.clockService.buildTimingDto(event, new Date());
        let maxPossibleScore = event.result?.maximumPossibleScore ?? 0;
        let allEntries: LeaderboardEntryDto[] = [];
        let resultSummary: EventResultSummaryDto | null = null;
        let resultState: 'PROVISIONAL' | 'FINALIZED' | 'PUBLISHED' = 'PROVISIONAL';

        if (event.result) {
          resultState =
            event.result.status === ResultStatus.PUBLISHED ? 'PUBLISHED' : 'FINALIZED';
          resultSummary = {
            id: event.result.id,
            eventId: event.result.eventId,
            rankingPolicyVersion: event.result.rankingPolicyVersion,
            qualificationCount: event.result.qualificationCount,
            maximumPossibleScore: event.result.maximumPossibleScore,
            effectiveEndAt: event.result.effectiveEndAt.toISOString(),
            finalizedAt: event.result.finalizedAt.toISOString(),
            status: event.result.status as unknown as SharedResultStatus,
            publishedAt: event.result.publishedAt ? event.result.publishedAt.toISOString() : null,
            publishedByUsername: event.result.publishedByAdmin?.username ?? null,
          };

          allEntries = event.result.teamResults.map((tr) => ({
            rank: tr.finalRank,
            teamId: tr.teamId,
            teamName: tr.teamNameSnapshot,
            teamCode: tr.teamCodeSnapshot,
            totalScore: tr.finalScore,
            maximumPossibleScore: maxPossibleScore,
            solvedCount: tr.solvedChallengeCount,
            currentClueOrder: tr.team.currentClueOrder,
            teamStatus: tr.team.status as unknown as SharedTeamStatus,
            totalAttempts: tr.correctAttemptCount + tr.incorrectAttemptCount,
            correctAttempts: tr.correctAttemptCount,
            incorrectAttempts: tr.incorrectAttemptCount,
            lastCorrectSolveAt: tr.lastCorrectSolveAt ? tr.lastCorrectSolveAt.toISOString() : null,
            lastCorrectSolveElapsedMs: tr.lastCorrectSolveElapsedMs,
            completedAt: tr.completedAt ? tr.completedAt.toISOString() : null,
            completionElapsedMs: tr.completionElapsedMs,
            qualificationStatus: tr.qualificationStatus as unknown as ProvisionalQualificationStatus,
          }));
        } else {
          const [maxScore, rankableTeams] = await Promise.all([
            this.computeMaximumPossibleScore(eventId),
            this.loadRankableTeams(eventId),
          ]);
          maxPossibleScore = maxScore;
          const ranked = this.rankingService.rankTeams(
            rankableTeams,
            event.qualificationCount,
          );

          allEntries = ranked.map((r) => ({
            rank: r.rank,
            teamId: r.teamId,
            teamName: r.teamName,
            teamCode: r.teamCode,
            totalScore: r.authoritativeScore,
            maximumPossibleScore: maxPossibleScore,
            solvedCount: r.solvedCount,
            currentClueOrder: r.currentClueOrder,
            teamStatus: r.teamStatus as unknown as SharedTeamStatus,
            totalAttempts: r.correctAttempts + r.incorrectAttempts,
            correctAttempts: r.correctAttempts,
            incorrectAttempts: r.incorrectAttempts,
            lastCorrectSolveAt: r.lastCorrectSolveAt ? r.lastCorrectSolveAt.toISOString() : null,
            lastCorrectSolveElapsedMs: r.lastCorrectSolveElapsedMs,
            completedAt: r.completedAt ? r.completedAt.toISOString() : null,
            completionElapsedMs: r.completionElapsedMs,
            qualificationStatus: r.provisionalQualificationStatus,
          }));
        }

        return {
          eventId: event.id,
          eventName: event.name,
          eventStatus: event.status as unknown as SharedEventStatus,
          timing,
          qualificationCount: event.qualificationCount,
          maximumPossibleScore: maxPossibleScore,
          resultState,
          resultSummary,
          allEntries,
        };
      },
    );

    if (!snapshot) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.EVENT_NOT_FOUND,
        'Event not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const { allEntries, timing, maximumPossibleScore: maxPossibleScore, resultState, resultSummary } = snapshot;

    const totalRegisteredTeams = allEntries.length;
    const participatingTeamCount = allEntries.filter((e) => e.totalAttempts > 0).length;
    const eligibleTeamCount = allEntries.filter(
      (e) => e.teamStatus !== SharedTeamStatus.DISQUALIFIED && e.totalAttempts > 0,
    ).length;
    const completedTeamCount = allEntries.filter(
      (e) => e.teamStatus === SharedTeamStatus.COMPLETED,
    ).length;

    // Filter AFTER global rank calculation so filtering never shifts official ranks
    let filtered = allEntries;
    if (options.search && options.search.trim().length > 0) {
      const q = options.search.trim().toLowerCase();
      filtered = filtered.filter(
        (e) =>
          e.teamName.toLowerCase().includes(q) ||
          e.teamCode.toLowerCase().includes(q),
      );
    }
    if (options.teamStatus) {
      filtered = filtered.filter(
        (e) => e.teamStatus === (options.teamStatus as unknown as SharedTeamStatus),
      );
    }
    if (options.qualificationStatus) {
      filtered = filtered.filter(
        (e) => e.qualificationStatus === options.qualificationStatus,
      );
    }

    const start = (page - 1) * pageSize;
    const pagedItems = filtered.slice(start, start + pageSize);

    return {
      eventId: snapshot.eventId,
      eventName: snapshot.eventName,
      eventStatus: snapshot.eventStatus,
      serverNow: serverNow.toISOString(),
      generatedAt: serverNow.toISOString(),
      timing,
      totalRegisteredTeams,
      participatingTeamCount,
      eligibleTeamCount,
      completedTeamCount,
      qualificationCount: snapshot.qualificationCount,
      maximumPossibleScore: maxPossibleScore,
      rankingPolicy: RANKING_POLICY_DESCRIPTION,
      resultState,
      resultSummary,
      entries: {
        items: pagedItems,
        total: filtered.length,
        page,
        pageSize,
      },
    };
  }

  async getParticipantRank(eventId: string, teamId: string): Promise<number | null> {
    const rankable = await this.loadRankableTeams(eventId);
    const ranked = this.rankingService.rankTeams(rankable, 0);
    return ranked.find((r) => r.teamId === teamId)?.rank ?? null;
  }
}
