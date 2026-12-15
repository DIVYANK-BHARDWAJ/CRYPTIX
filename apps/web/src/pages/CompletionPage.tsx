import { Link, Navigate } from 'react-router-dom';
import { Award, CheckCircle2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/common/loading-state';
import { formatCompetitionDuration } from '@/components/common/competition-timer';
import { useTeamMe } from '@/hooks/use-auth';
import { useTeamProgress } from '@/hooks/use-gameplay';

export function CompletionPage() {
  const { data: team, isLoading: teamLoading } = useTeamMe();
  const { data: progress, isLoading: progLoading } = useTeamProgress(Boolean(team));

  if (teamLoading || progLoading) {
    return <LoadingState label="Loading completion summary..." />;
  }

  if (!team) {
    return <Navigate to="/play/login" replace />;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 py-4">
      <Card className="border-[#22C55E]/40 bg-[#111B2A]">
        <CardHeader>
          <Badge variant="success" className="w-fit">
            INVESTIGATION COMPLETE
          </Badge>
          <CardTitle className="mt-3 flex items-center gap-2.5 text-2xl text-[#E2E8F0]">
            <CheckCircle2 className="h-6 w-6 text-[#22C55E]" />
            All Required Evidence Verified
          </CardTitle>
          <CardDescription className="text-[#94A3B8]">
            Investigation complete. All required evidence has been verified and your performance has
            been securely recorded for <strong className="text-[#E2E8F0]">{team.teamName}</strong>.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 font-mono text-xs">
            <div className="rounded border border-[#253142] bg-[#080C14] p-4">
              <div className="text-[#94A3B8]">TOTAL SCORE</div>
              <div className="mt-1 text-2xl font-bold text-[#22D3EE]">
                {progress?.score ?? team.score} / {progress?.maximumPossibleScore ?? 1000}
              </div>
            </div>
            <div className="rounded border border-[#253142] bg-[#080C14] p-4">
              <div className="text-[#94A3B8]">SOLVED CHALLENGES</div>
              <div className="mt-1 text-2xl font-bold text-[#E2E8F0]">
                {progress?.solvedCount ?? 0} / {progress?.totalClues ?? 10}
              </div>
            </div>
            <div className="rounded border border-[#253142] bg-[#080C14] p-4">
              <div className="text-[#94A3B8]">ACTIVE COMPLETION TIME</div>
              <div className="mt-1 text-lg font-bold text-[#E2E8F0]">
                {formatCompetitionDuration(progress?.activeElapsedMilliseconds ?? 0)}
              </div>
            </div>
            <div className="rounded border border-[#253142] bg-[#080C14] p-4">
              <div className="text-[#94A3B8]">ATTEMPTS</div>
              <div className="mt-1 text-lg font-bold text-[#E2E8F0]">
                {progress?.correctAttempts ?? 0} correct · {progress?.incorrectAttempts ?? 0} wrong
              </div>
            </div>
          </div>

          <div className="rounded border border-[#253142] bg-[#0D1420] p-4 text-xs text-[#94A3B8]">
            {progress?.resultsPublished ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-[#22C55E]">Official results have been published.</span>
                <Link to="/play/results">
                  <Button size="sm">
                    <Award className="h-4 w-4" />
                    View Official Result
                  </Button>
                </Link>
              </div>
            ) : (
              <span>
                Official results will be announced after the competition concludes.
              </span>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
