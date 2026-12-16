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
      <Card className="obsidian-classified-card border-[#40351F]">
        <CardHeader>
          <Badge variant="success" className="w-fit">
            INVESTIGATION COMPLETE
          </Badge>
          <CardTitle className="mt-3 flex items-center gap-2.5 text-2xl text-[#F4F1E8]">
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#40351F] bg-[#1B1B1B] text-[#E5B94E]">
              <CheckCircle2 className="h-5 w-5 text-[#39C98A]" />
            </span>
            All Required Evidence Verified
          </CardTitle>
          <CardDescription>
            Investigation complete. All required evidence has been verified and your performance has
            been securely recorded for <strong className="text-[#F4F1E8]">{team.teamName}</strong>.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          <div className="grid gap-3 font-mono text-xs sm:grid-cols-2">
            <div className="rounded-md border border-[#40351F] bg-[#080808] p-4">
              <div className="text-[#8C692D]">TOTAL SCORE</div>
              <div className="mt-1.5 text-2xl font-bold text-[#E5B94E]">
                {progress?.score ?? team.score} / {progress?.maximumPossibleScore ?? 1000}
              </div>
            </div>
            <div className="rounded-md border border-[#30343B] bg-[#080808] p-4">
              <div className="text-[#858585]">SOLVED CHALLENGES</div>
              <div className="mt-1.5 text-2xl font-bold text-[#F4F1E8]">
                {progress?.solvedCount ?? 0} / {progress?.totalClues ?? 10}
              </div>
            </div>
            <div className="rounded-md border border-[#30343B] bg-[#080808] p-4">
              <div className="text-[#858585]">ACTIVE COMPLETION TIME</div>
              <div className="mt-1.5 text-lg font-bold text-[#F4F1E8]">
                {formatCompetitionDuration(progress?.activeElapsedMilliseconds ?? 0)}
              </div>
            </div>
            <div className="rounded-md border border-[#30343B] bg-[#080808] p-4">
              <div className="text-[#858585]">ATTEMPTS</div>
              <div className="mt-1.5 text-lg font-bold text-[#F4F1E8]">
                {progress?.correctAttempts ?? 0} correct · {progress?.incorrectAttempts ?? 0} wrong
              </div>
            </div>
          </div>

          <div className="rounded-md border border-[#30343B] bg-[#080808] p-4 text-xs text-[#A5A5A5]">
            {progress?.resultsPublished ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-medium text-[#39C98A]">
                  Official results have been published.
                </span>
                <Link to="/play/results">
                  <Button size="sm">
                    <Award className="h-4 w-4" />
                    View Official Result
                  </Button>
                </Link>
              </div>
            ) : (
              <span>
                Official standings and qualification statuses will be published after the competition concludes.
              </span>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
