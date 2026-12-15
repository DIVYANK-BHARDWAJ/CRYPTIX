import { Injectable } from '@nestjs/common';
import { Prisma, TeamStatus } from '@prisma/client';
import { ScoreIntegrityIssueDto, ScoreIntegrityReportDto } from '@cryptix/shared';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ScoreIntegrityService {
  constructor(private readonly prisma: PrismaService) {}

  async verifyEventScoreIntegrity(
    eventId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<ScoreIntegrityReportDto> {
    const client = tx ?? this.prisma;
    const [teams, solveAggs] = await Promise.all([
      client.team.findMany({
        where: { eventId },
        select: {
          id: true,
          teamCode: true,
          score: true,
          currentClueOrder: true,
          status: true,
          completedAt: true,
        },
      }),
      client.solve.groupBy({
        by: ['teamId'],
        where: { eventId },
        _sum: { awardedPoints: true },
        _count: { _all: true },
      }),
    ]);

    const solveMap = new Map(
      solveAggs.map((s) => [
        s.teamId,
        {
          points: s._sum.awardedPoints ?? 0,
          count: s._count._all,
        },
      ]),
    );

    const issues: ScoreIntegrityIssueDto[] = [];
    for (const team of teams) {
      const agg = solveMap.get(team.id) ?? { points: 0, count: 0 };

      if (team.score !== agg.points) {
        issues.push({
          teamId: team.id,
          teamCode: team.teamCode,
          issue: `Cached Team.score (${team.score}) != sum of Solve.awardedPoints (${agg.points})`,
          cachedScore: team.score,
          authoritativeScore: agg.points,
        });
      }

      if (team.currentClueOrder !== agg.count + 1) {
        issues.push({
          teamId: team.id,
          teamCode: team.teamCode,
          issue: `Team.currentClueOrder (${team.currentClueOrder}) != solvedCount + 1 (${agg.count + 1})`,
          cachedScore: team.score,
          authoritativeScore: agg.points,
        });
      }

      if (team.status === TeamStatus.COMPLETED && team.completedAt === null) {
        issues.push({
          teamId: team.id,
          teamCode: team.teamCode,
          issue: 'Team.status is COMPLETED but completedAt is null',
          cachedScore: team.score,
          authoritativeScore: agg.points,
        });
      }
    }

    return {
      eventId,
      valid: issues.length === 0,
      checkedAt: new Date().toISOString(),
      teamCount: teams.length,
      issues,
    };
  }
}
