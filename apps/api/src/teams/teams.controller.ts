import { Controller, Get, HttpStatus, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ClueStatus, ResultStatus, TeamStatus } from '@prisma/client';
import {
  CRYPTIX_ERROR_CODES,
  InvestigationNotebookResponse,
  ParticipantResultResponse,
  TeamProgressResponse,
  TeamRosterResponse,
  TeamStatus as SharedTeamStatus,
} from '@cryptix/shared';
import { PrismaService } from '../prisma/prisma.service';
import { TeamAuthGuard } from '../auth/guards/team-auth.guard';
import { CurrentTeam } from '../auth/decorators/current-subject.decorator';
import { ValidatedTeamSession } from '../auth/session.service';
import { RegistrationService } from '../registration/registration.service';
import { CompetitionClockService } from '../events/competition-clock.service';
import { LeaderboardService } from '../leaderboard/leaderboard.service';
import { ResultFinalizationService } from '../leaderboard/result-finalization.service';
import { CryptixHttpException } from '../common/exceptions/cryptix.exception';

@ApiTags('Teams')
@Controller('teams')
@UseGuards(TeamAuthGuard)
export class TeamsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clockService: CompetitionClockService,
    private readonly leaderboardService: LeaderboardService,
    private readonly resultFinalizationService: ResultFinalizationService,
    private readonly registrationService: RegistrationService,
  ) {}

  @Get('me/roster')
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @ApiOperation({ summary: 'Retrieve authenticated team roster and registration eligibility' })
  getMyRoster(@CurrentTeam() authTeam: ValidatedTeamSession['team']): Promise<TeamRosterResponse> {
    return this.registrationService.getTeamRoster(authTeam.id);
  }

  @Get('me/progress')
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @ApiOperation({ summary: 'Retrieve authenticated team progress and authoritative solve summary' })
  async getMyProgress(
    @CurrentTeam() authTeam: ValidatedTeamSession['team'],
  ): Promise<TeamProgressResponse> {
    const serverNow = new Date();

    const [
      team,
      event,
      publishedCluesAgg,
      solveAggregate,
      submissionCounts,
      latestSolve,
    ] = await Promise.all([
      this.prisma.team.findUnique({
        where: { id: authTeam.id },
        select: {
          teamName: true,
          teamCode: true,
          currentClueOrder: true,
          score: true,
          status: true,
          startedAt: true,
          completedAt: true,
        },
      }),
      this.prisma.event.findUnique({
        where: { id: authTeam.eventId },
        select: {
          status: true,
          durationSeconds: true,
          expectedClueCount: true,
          participantRankVisible: true,
          startedAt: true,
          endsAt: true,
          pausedAt: true,
          completedAt: true,
          totalPausedMilliseconds: true,
          result: { select: { status: true } },
        },
      }),
      this.prisma.clue.aggregate({
        where: {
          eventId: authTeam.eventId,
          status: ClueStatus.PUBLISHED,
        },
        _count: { _all: true },
        _sum: { points: true },
      }),
      this.prisma.solve.aggregate({
        where: { teamId: authTeam.id },
        _sum: { awardedPoints: true },
        _count: { _all: true },
      }),
      this.prisma.submission.groupBy({
        by: ['isCorrect'],
        where: { teamId: authTeam.id },
        _count: { _all: true },
      }),
      this.prisma.solve.findFirst({
        where: { teamId: authTeam.id },
        orderBy: [{ firstCorrectAt: 'desc' }],
        select: { firstCorrectAt: true },
      }),
    ]);

    if (!team || !event) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
        'Team or event not found',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const authoritativeScore = solveAggregate._sum.awardedPoints ?? 0;
    const activeElapsedMilliseconds = this.clockService.computeActiveElapsedMilliseconds(
      event,
      team.completedAt ?? serverNow,
    );

    let correctAttempts = 0;
    let incorrectAttempts = 0;
    for (const row of submissionCounts) {
      if (row.isCorrect) correctAttempts = row._count._all;
      else incorrectAttempts = row._count._all;
    }

    const currentRank = event.participantRankVisible
      ? await this.leaderboardService.getParticipantRank(authTeam.eventId, authTeam.id)
      : null;

    return {
      teamName: team.teamName,
      teamCode: team.teamCode,
      currentClueOrder: team.currentClueOrder,
      totalClues: publishedCluesAgg._count._all || event.expectedClueCount,
      solvedCount: solveAggregate._count._all,
      score: authoritativeScore,
      maximumPossibleScore:
        publishedCluesAgg._sum.points ?? event.expectedClueCount * 100,
      correctAttempts,
      incorrectAttempts,
      status: team.status as unknown as SharedTeamStatus,
      startedAt: team.startedAt ? team.startedAt.toISOString() : null,
      completedAt: team.completedAt ? team.completedAt.toISOString() : null,
      lastCorrectSolveAt: latestSolve ? latestSolve.firstCorrectAt.toISOString() : null,
      activeElapsedMilliseconds,
      participantRankVisible: event.participantRankVisible,
      currentRank,
      resultsPublished: event.result?.status === ResultStatus.PUBLISHED,
      timing: this.clockService.buildTimingDto(event, serverNow),
    };
  }

  @Get('me/results')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({ summary: 'Get authenticated team published official result' })
  getMyResults(
    @CurrentTeam() authTeam: ValidatedTeamSession['team'],
  ): Promise<ParticipantResultResponse> {
    return this.resultFinalizationService.getParticipantResult(
      authTeam.eventId,
      authTeam.id,
    );
  }

  @Get('me/notebook')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({ summary: 'Get authenticated team read-only investigation notebook of verified findings' })
  async getMyNotebook(
    @CurrentTeam() authTeam: ValidatedTeamSession['team'],
  ): Promise<InvestigationNotebookResponse> {
    const team = await this.prisma.team.findUnique({
      where: { id: authTeam.id },
      select: { id: true, teamName: true, teamCode: true, status: true },
    });

    if (!team) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNAUTHENTICATED,
        'Team not found',
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (team.status === TeamStatus.DISQUALIFIED) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.TEAM_DISQUALIFIED,
        'Disqualified teams cannot access the investigation notebook',
        HttpStatus.FORBIDDEN,
      );
    }

    const solves = await this.prisma.solve.findMany({
      where: { teamId: team.id, eventId: authTeam.eventId },
      include: {
        clue: {
          select: {
            id: true,
            order: true,
            title: true,
            answerFields: {
              select: {
                fieldKey: true,
                label: true,
                unit: true,
                displayOrder: true,
              },
              orderBy: { displayOrder: 'asc' },
            },
          },
        },
        submission: {
          select: {
            submittedAnswer: true,
            submittedAnswersJson: true,
          },
        },
      },
      orderBy: { clue: { order: 'asc' } },
    });

    return {
      teamName: team.teamName,
      teamCode: team.teamCode,
      entries: solves.map((s) => {
        const rawMap =
          s.submission.submittedAnswersJson &&
          typeof s.submission.submittedAnswersJson === 'object' &&
          !Array.isArray(s.submission.submittedAnswersJson)
            ? (s.submission.submittedAnswersJson as Record<string, string>)
            : null;

        const verifiedFindings =
          s.clue.answerFields.length > 0 && rawMap
            ? s.clue.answerFields.map((f) => ({
                fieldKey: f.fieldKey,
                label: f.label,
                value: String(rawMap[f.fieldKey] ?? ''),
                unit: f.unit,
              }))
            : [
                {
                  fieldKey: 'answer',
                  label: 'Verified Finding',
                  value: s.submission.submittedAnswer,
                  unit: null,
                },
              ];

        return {
          clueId: s.clue.id,
          clueOrder: s.clue.order,
          clueTitle: s.clue.title,
          awardedPoints: s.awardedPoints,
          solvedAt: s.firstCorrectAt.toISOString(),
          elapsedMilliseconds: s.elapsedMilliseconds,
          verifiedFindings,
        };
      }),
    };
  }
}
