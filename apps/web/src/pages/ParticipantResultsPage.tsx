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
        <Card className="border-[#30343B] bg-[#111111]">
          <CardHeader>
            <Badge variant="default" className="w-fit">RESULTS PENDING</Badge>
            <CardTitle className="mt-2 flex items-center gap-2">
              <Clock className="h-5 w-5 text-[#E5B94E]" />
              Official Results Pending Publication
            </CardTitle>
            <CardDescription>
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
  const isDisqualified = result.qualificationStatus === 'DISQUALIFIED';

  return (
    <div className="mx-auto max-w-2xl space-y-6 py-4">
      <Card
        className={
          isQualified
            ? 'obsidian-classified-card border-[#E5B94E]/60'
            : isDisqualified
              ? 'border-[#E05252]/45 bg-[#111111]'
              : 'border-[#30343B] bg-[#111111]'
        }
      >
        <CardHeader>
          <Badge
            variant={isQualified ? 'success' : isDisqualified ? 'danger' : 'muted'}
            className="w-fit"
          >
            OFFICIAL RESULT // {result.qualificationStatus}
          </Badge>
          <CardTitle className="mt-3 flex items-center gap-2.5 text-2xl text-[#F4F1E8]">
            <Award className="h-6 w-6 text-[#E5B94E]" />
            {result.teamName} ({result.teamCode})
          </CardTitle>
          <CardDescription>
            {isQualified
              ? 'Congratulations — your team has officially qualified for the next stage of CRYPTIX.'
              : isDisqualified
                ? 'Your team has been disqualified from official standings.'
                : 'Thank you for competing in CRYPTIX. Official competition results are recorded below.'}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <div className="grid gap-3 font-mono text-xs sm:grid-cols-2">
            <div className="rounded-md border border-[#40351F] bg-[#080808] p-4">
              <div className="text-[#8C692D]">FINAL RANK</div>
              <div className="mt-1.5 text-2xl font-bold text-[#E5B94E]">
                {result.finalRank !== null && result.finalRank !== undefined
                  ? `#${result.finalRank}`
                  : '—'}
              </div>
            </div>
            <div className="rounded-md border border-[#30343B] bg-[#080808] p-4">
              <div className="text-[#858585]">FINAL SCORE</div>
              <div className="mt-1.5 text-2xl font-bold text-[#F4F1E8]">
                {result.finalScore ?? 0} / {result.maximumPossibleScore ?? 1000}
              </div>
            </div>
            <div className="rounded-md border border-[#30343B] bg-[#080808] p-4">
              <div className="text-[#858585]">SOLVED CHALLENGES</div>
              <div className="mt-1.5 text-lg font-bold text-[#F4F1E8]">
                {result.solvedChallengeCount ?? 0} / {result.totalChallenges ?? 10}
              </div>
            </div>
            <div className="rounded-md border border-[#30343B] bg-[#080808] p-4">
              <div className="text-[#858585]">RECORDED ACTIVE TIME</div>
              <div className="mt-1.5 text-lg font-bold text-[#F4F1E8]">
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
