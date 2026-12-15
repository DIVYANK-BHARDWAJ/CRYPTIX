import { Link, Navigate } from 'react-router-dom';
import { Award, Clock } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/common/loading-state';
import { formatCompetitionDuration } from '@/components/common/competition-timer';
import { useTeamMe } from '@/hooks/use-auth';
import { useParticipantResults } from '@/hooks/use-gameplay';

export function ParticipantResultsPage() {
  const { data: team, isLoading: teamLoading } = useTeamMe();
  const { data: result, isLoading: resLoading } = useParticipantResults(Boolean(team));

  if (teamLoading || resLoading) {
    return <LoadingState label="Retrieving official results..." />;
  }

  if (!team) {
    return <Navigate to="/play/login" replace />;
  }

  if (!result || !result.published) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <Card className="border-[#253142] bg-[#111B2A]">
          <CardHeader>
            <Badge variant="blue" className="w-fit">RESULTS PENDING</Badge>
            <CardTitle className="mt-2 flex items-center gap-2">
              <Clock className="h-5 w-5 text-[#22D3EE]" />
              Official Results Pending Publication
            </CardTitle>
            <CardDescription className="text-[#94A3B8]">
              Official rankings and qualification statuses have not been published by the organizers yet.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link to="/play/investigation">
              <Button variant="outline" size="sm">Return to Terminal</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isQualified = result.qualificationStatus === 'QUALIFIED';

  return (
    <div className="mx-auto max-w-2xl space-y-6 py-4">
      <Card
        className={
          isQualified
            ? 'border-[#22C55E]/50 bg-[#111B2A]'
            : 'border-[#253142] bg-[#111B2A]'
        }
      >
        <CardHeader>
          <Badge variant={isQualified ? 'success' : 'muted'} className="w-fit">
            OFFICIAL RESULT // {result.qualificationStatus}
          </Badge>
          <CardTitle className="mt-3 flex items-center gap-2.5 text-2xl text-[#E2E8F0]">
            <Award className="h-6 w-6 text-[#22D3EE]" />
            {result.teamName} ({result.teamCode})
          </CardTitle>
          <CardDescription className="text-[#94A3B8]">
            {isQualified
              ? 'Congratulations — your team has officially qualified for the next round.'
              : 'Thank you for competing in CRYPTIX. Official competition results are recorded below.'}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 font-mono text-xs">
            <div className="rounded border border-[#253142] bg-[#080C14] p-4">
              <div className="text-[#94A3B8]">FINAL RANK</div>
              <div className="mt-1 text-2xl font-bold text-[#22D3EE]">
                {result.finalRank !== null && result.finalRank !== undefined
                  ? `#${result.finalRank}`
                  : '—'}
              </div>
            </div>
            <div className="rounded border border-[#253142] bg-[#080C14] p-4">
              <div className="text-[#94A3B8]">FINAL SCORE</div>
              <div className="mt-1 text-2xl font-bold text-[#E2E8F0]">
                {result.finalScore ?? 0} / {result.maximumPossibleScore ?? 1000}
              </div>
            </div>
            <div className="rounded border border-[#253142] bg-[#080C14] p-4">
              <div className="text-[#94A3B8]">SOLVED CHALLENGES</div>
              <div className="mt-1 text-lg font-bold text-[#E2E8F0]">
                {result.solvedChallengeCount ?? 0} / {result.totalChallenges ?? 10}
              </div>
            </div>
            <div className="rounded border border-[#253142] bg-[#080C14] p-4">
              <div className="text-[#94A3B8]">RECORDED ACTIVE TIME</div>
              <div className="mt-1 text-lg font-bold text-[#E2E8F0]">
                {formatCompetitionDuration(
                  result.completionElapsedMs ?? result.lastCorrectSolveElapsedMs ?? 0,
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
