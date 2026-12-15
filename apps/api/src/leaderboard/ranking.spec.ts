import { TeamStatus } from '@prisma/client';
import { QualificationStatus } from '@cryptix/shared';
import { RankableTeamInput, RankingService } from './ranking.service';

describe('RankingService', () => {
  const service = new RankingService();

  function makeTeam(overrides: Partial<RankableTeamInput>): RankableTeamInput {
    return {
      teamId: '00000000-0000-0000-0000-000000000001',
      teamName: 'Team',
      teamCode: 'T-01',
      teamStatus: TeamStatus.ACTIVE,
      currentClueOrder: 1,
      completedAt: null,
      authoritativeScore: 0,
      solvedCount: 0,
      correctAttempts: 0,
      incorrectAttempts: 0,
      lastCorrectSolveAt: null,
      lastCorrectSolveElapsedMs: null,
      completionElapsedMs: null,
      ...overrides,
    };
  }

  it('ranks by higher score first, then lower active elapsed time, then earlier timestamp', () => {
    const teams: RankableTeamInput[] = [
      makeTeam({
        teamId: 't-nexus',
        teamName: 'Nexus',
        teamCode: 'NEXUS',
        authoritativeScore: 1000,
        solvedCount: 10,
        correctAttempts: 10,
        lastCorrectSolveElapsedMs: 2840_000,
        lastCorrectSolveAt: new Date('2026-12-15T10:47:20Z'),
      }),
      makeTeam({
        teamId: 't-orion',
        teamName: 'Orion',
        teamCode: 'ORION',
        authoritativeScore: 1000,
        solvedCount: 10,
        correctAttempts: 10,
        lastCorrectSolveElapsedMs: 2530_000,
        lastCorrectSolveAt: new Date('2026-12-15T10:42:10Z'),
      }),
      makeTeam({
        teamId: 't-atlas',
        teamName: 'Atlas',
        teamCode: 'ATLAS',
        authoritativeScore: 600,
        solvedCount: 6,
        correctAttempts: 6,
        lastCorrectSolveElapsedMs: 1350_000,
        lastCorrectSolveAt: new Date('2026-12-15T10:22:30Z'),
      }),
      makeTeam({
        teamId: 't-cipher',
        teamName: 'Cipher',
        teamCode: 'CIPHER',
        authoritativeScore: 800,
        solvedCount: 8,
        correctAttempts: 8,
        lastCorrectSolveElapsedMs: 1875_000,
        lastCorrectSolveAt: new Date('2026-12-15T10:31:15Z'),
      }),
      makeTeam({
        teamId: 't-phantom',
        teamName: 'Phantom',
        teamCode: 'PHANTOM',
        authoritativeScore: 800,
        solvedCount: 8,
        correctAttempts: 8,
        lastCorrectSolveElapsedMs: 2140_000,
        lastCorrectSolveAt: new Date('2026-12-15T10:35:40Z'),
      }),
    ];

    const ranked = service.rankTeams(teams, 3);
    expect(ranked.map((r) => r.teamName)).toEqual([
      'Orion',
      'Nexus',
      'Cipher',
      'Phantom',
      'Atlas',
    ]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(ranked.map((r) => r.finalQualificationStatus)).toEqual([
      QualificationStatus.QUALIFIED,
      QualificationStatus.QUALIFIED,
      QualificationStatus.QUALIFIED,
      QualificationStatus.ELIMINATED,
      QualificationStatus.ELIMINATED,
    ]);
  });

  it('excludes disqualified and non-participating teams and handles insufficient eligible teams', () => {
    const teams: RankableTeamInput[] = [
      makeTeam({
        teamId: 'b-zero',
        teamCode: 'ZERO-B',
        incorrectAttempts: 2,
        authoritativeScore: 0,
      }),
      makeTeam({
        teamId: 'a-zero',
        teamCode: 'ZERO-A',
        incorrectAttempts: 1,
        authoritativeScore: 0,
      }),
      makeTeam({
        teamId: 'disq',
        teamCode: 'DISQ',
        teamStatus: TeamStatus.DISQUALIFIED,
        authoritativeScore: 900,
        correctAttempts: 9,
      }),
      makeTeam({
        teamId: 'nopart',
        teamCode: 'NOPART',
        authoritativeScore: 0,
        correctAttempts: 0,
        incorrectAttempts: 0,
      }),
    ];

    const ranked = service.rankTeams(teams, 5);
    const qualified = ranked.filter(
      (r) => r.finalQualificationStatus === QualificationStatus.QUALIFIED,
    );
    expect(qualified).toHaveLength(2);
    expect(qualified.map((q) => q.teamId)).toEqual(['a-zero', 'b-zero']);

    const disq = ranked.find((r) => r.teamId === 'disq')!;
    expect(disq.rank).toBeNull();
    expect(disq.finalQualificationStatus).toBe(QualificationStatus.DISQUALIFIED);

    const nopart = ranked.find((r) => r.teamId === 'nopart')!;
    expect(nopart.rank).toBeNull();
    expect(nopart.finalQualificationStatus).toBe(QualificationStatus.NOT_PARTICIPATED);
  });
});
