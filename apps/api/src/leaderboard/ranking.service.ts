import { Injectable } from '@nestjs/common';
import { TeamStatus } from '@prisma/client';
import {
  ProvisionalQualificationStatus,
  QualificationStatus,
} from '@cryptix/shared';

export interface RankableTeamInput {
  teamId: string;
  teamName: string;
  teamCode: string;
  teamStatus: TeamStatus;
  currentClueOrder: number;
  completedAt: Date | null;
  authoritativeScore: number;
  solvedCount: number;
  correctAttempts: number;
  incorrectAttempts: number;
  lastCorrectSolveAt: Date | null;
  lastCorrectSolveElapsedMs: number | null;
  completionElapsedMs: number | null;
}

export interface RankedTeamOutput extends RankableTeamInput {
  rank: number | null;
  finalQualificationStatus: QualificationStatus;
  provisionalQualificationStatus: ProvisionalQualificationStatus;
}

export const RANKING_POLICY_VERSION = 'v1';
export const RANKING_POLICY_DESCRIPTION =
  '1) Higher total score, 2) Lower active elapsed ms at last correct solve, 3) Earlier server timestamp of last correct solve, 4) Stable team ID.';

@Injectable()
export class RankingService {
  rankTeams(
    teams: RankableTeamInput[],
    qualificationCount: number,
  ): RankedTeamOutput[] {
    const eligibleParticipating: RankableTeamInput[] = [];
    const disqualified: RankableTeamInput[] = [];
    const nonParticipating: RankableTeamInput[] = [];

    for (const t of teams) {
      const totalAttempts = t.correctAttempts + t.incorrectAttempts;
      if (t.teamStatus === TeamStatus.DISQUALIFIED) {
        disqualified.push(t);
      } else if (totalAttempts === 0) {
        nonParticipating.push(t);
      } else {
        eligibleParticipating.push(t);
      }
    }

    eligibleParticipating.sort((a, b) => {
      if (b.authoritativeScore !== a.authoritativeScore) {
        return b.authoritativeScore - a.authoritativeScore;
      }

      // Teams with zero solves do not tie-break on login/attempt time
      if (a.authoritativeScore > 0 && b.authoritativeScore > 0) {
        const aElapsed = a.lastCorrectSolveElapsedMs ?? Number.MAX_SAFE_INTEGER;
        const bElapsed = b.lastCorrectSolveElapsedMs ?? Number.MAX_SAFE_INTEGER;
        if (aElapsed !== bElapsed) {
          return aElapsed - bElapsed;
        }

        const aTs = a.lastCorrectSolveAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const bTs = b.lastCorrectSolveAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
        if (aTs !== bTs) {
          return aTs - bTs;
        }
      }

      return a.teamId.localeCompare(b.teamId);
    });

    const cutoff = Math.max(0, qualificationCount);
    const ranked: RankedTeamOutput[] = [];

    eligibleParticipating.forEach((team, idx) => {
      const rank = idx + 1;
      const isQualified = rank <= cutoff;
      ranked.push({
        ...team,
        rank,
        finalQualificationStatus: isQualified
          ? QualificationStatus.QUALIFIED
          : QualificationStatus.ELIMINATED,
        provisionalQualificationStatus: isQualified
          ? 'PROJECTED_QUALIFIED'
          : 'PROJECTED_ELIMINATED',
      });
    });

    // Sort non-participating and disqualified deterministically by teamCode/teamId
    nonParticipating.sort((a, b) => a.teamCode.localeCompare(b.teamCode));
    for (const team of nonParticipating) {
      ranked.push({
        ...team,
        rank: null,
        finalQualificationStatus: QualificationStatus.NOT_PARTICIPATED,
        provisionalQualificationStatus: 'NOT_PARTICIPATED',
      });
    }

    disqualified.sort((a, b) => a.teamCode.localeCompare(b.teamCode));
    for (const team of disqualified) {
      ranked.push({
        ...team,
        rank: null,
        finalQualificationStatus: QualificationStatus.DISQUALIFIED,
        provisionalQualificationStatus: 'DISQUALIFIED',
      });
    }

    return ranked;
  }
}
