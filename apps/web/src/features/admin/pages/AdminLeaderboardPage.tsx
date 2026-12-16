import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Lock,
  Search,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingState } from '@/components/common/loading-state';
import { ServerTimer } from '@/components/common/server-timer';
import {
  useAdminLeaderboard,
  useFinalizeResults,
  usePublishResults,
  useVerifyScoreIntegrity,
} from '@/hooks/use-admin';
import { ApiClientError } from '@/lib/api-client';
import { formatElapsedMs, formatIstTimestamp } from '../format-ist';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || '/api/v1';

export function AdminLeaderboardPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const [search, setSearch] = useState('');
  const [teamStatus, setTeamStatus] = useState('');
  const [qualificationStatus, setQualificationStatus] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, dataUpdatedAt } = useAdminLeaderboard(
    eventId,
    {
      search: search || undefined,
      teamStatus: teamStatus || undefined,
      qualificationStatus: qualificationStatus || undefined,
      page,
      pageSize: 50,
    },
    true,
  );

  const integrityMutation = useVerifyScoreIntegrity(eventId ?? '');
  const finalizeMutation = useFinalizeResults(eventId ?? '');
  const publishMutation = usePublishResults(eventId ?? '');
  const [confirmPublish, setConfirmPublish] = useState(false);

  if (isLoading && !data) {
    return <LoadingState label="Computing deterministic leaderboard..." />;
  }

  if (!data) {
    return null;
  }

  const downloadOfficialCsv = (type: string) => {
    window.open(
      `${API_BASE_URL}/admin/events/${eventId}/results/export?type=${type}`,
      '_blank',
      'noopener,noreferrer',
    );
  };

  const actionError = finalizeMutation.error ?? publishMutation.error ?? integrityMutation.error;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#30343B] pb-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-[#F4F1E8]">Official Leaderboard</h1>
            <Badge
              variant={
                data.resultState === 'PUBLISHED'
                  ? 'success'
                  : data.resultState === 'FINALIZED'
                    ? 'blue'
                    : 'warning'
              }
            >
              {data.resultState}
            </Badge>
          </div>
          <p className="mt-1 font-mono text-xs text-[#A5A5A5]">
            {data.rankingPolicy} · Last refreshed:{' '}
            {dataUpdatedAt ? formatIstTimestamp(new Date(dataUpdatedAt).toISOString()) : '—'}
          </p>
        </div>

        <ServerTimer
          serverNow={data.timing.serverNow}
          remainingMilliseconds={data.timing.remainingMilliseconds}
          eventStatus={data.timing.status}
        />
      </div>

      {isError && (
        <div className="flex items-center gap-2 rounded border border-[#F0A93B]/40 bg-[#F0A93B]/10 px-4 py-2.5 text-xs text-[#F0A93B]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Leaderboard polling failed; showing last verified snapshot.</span>
        </div>
      )}

      {actionError && (
        <div className="rounded border border-[#E05252]/40 bg-[#E05252]/10 px-4 py-2.5 text-xs text-[#E05252]">
          {actionError instanceof ApiClientError ? actionError.message : 'Action failed'}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="border-[#30343B] bg-[#111111]">
          <CardHeader className="pb-1">
            <CardDescription className="font-mono text-xs uppercase">Registered</CardDescription>
            <CardTitle className="font-mono text-xl">{data.totalRegisteredTeams}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="border-[#30343B] bg-[#111111]">
          <CardHeader className="pb-1">
            <CardDescription className="font-mono text-xs uppercase">Participating</CardDescription>
            <CardTitle className="font-mono text-xl">{data.participatingTeamCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="border-[#30343B] bg-[#111111]">
          <CardHeader className="pb-1">
            <CardDescription className="font-mono text-xs uppercase">Completed</CardDescription>
            <CardTitle className="font-mono text-xl">{data.completedTeamCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="border-[#30343B] bg-[#111111]">
          <CardHeader className="pb-1">
            <CardDescription className="font-mono text-xs uppercase">Qualifiers Cutoff</CardDescription>
            <CardTitle className="font-mono text-xl text-[#E5B94E]">
              Top {data.qualificationCount}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="border-[#30343B] bg-[#111111]">
          <CardHeader className="pb-1">
            <CardDescription className="font-mono text-xs uppercase">Max Score</CardDescription>
            <CardTitle className="font-mono text-xl">{data.maximumPossibleScore}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card className="border-[#30343B] bg-[#111111]">
        <CardHeader>
          <CardTitle className="text-base">Result Controls &amp; Official Exports</CardTitle>
          <CardDescription>
            Results finalize automatically on event end and can be verified, finalized, published, and exported here.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={integrityMutation.isPending}
              onClick={() => void integrityMutation.mutateAsync()}
            >
              <ShieldCheck className="h-4 w-4" />
              Verify Score Integrity
            </Button>

            {data.eventStatus === 'FINISHED' && data.resultState === 'PROVISIONAL' && (
              <Button
                size="sm"
                disabled={finalizeMutation.isPending}
                onClick={() => void finalizeMutation.mutateAsync()}
              >
                <Lock className="h-4 w-4" />
                Finalize Official Results
              </Button>
            )}

            {data.resultState === 'FINALIZED' && (
              <Button
                size="sm"
                disabled={publishMutation.isPending}
                onClick={() => setConfirmPublish(true)}
              >
                <Send className="h-4 w-4" />
                Publish Results to Participants
              </Button>
            )}

            {data.resultState !== 'PROVISIONAL' && (
              <>
                <Button size="sm" variant="secondary" onClick={() => downloadOfficialCsv('leaderboard')}>
                  <Download className="h-3.5 w-3.5" />
                  Official Leaderboard CSV
                </Button>
                <Button size="sm" variant="outline" onClick={() => downloadOfficialCsv('qualified')}>
                  <Download className="h-3.5 w-3.5" />
                  Qualified Teams CSV
                </Button>
                <Button size="sm" variant="outline" onClick={() => downloadOfficialCsv('challenge-performance')}>
                  <Download className="h-3.5 w-3.5" />
                  Challenge Durations CSV
                </Button>
              </>
            )}
          </div>

          {integrityMutation.data && (
            <div
              className={
                integrityMutation.data.valid
                  ? 'flex items-center gap-2 rounded border border-[#39C98A]/40 bg-[#39C98A]/10 px-3 py-2 text-xs text-[#39C98A]'
                  : 'rounded border border-[#E05252]/40 bg-[#E05252]/10 px-3 py-2 text-xs text-[#E05252]'
              }
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                {integrityMutation.data.valid
                  ? `Score integrity verified across ${integrityMutation.data.teamCount} team(s): 0 discrepancies.`
                  : `Integrity failed: ${integrityMutation.data.issues.map((i) => i.issue).join('; ')}`}
              </span>
            </div>
          )}

          {confirmPublish && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-[#F0A93B]/40 bg-[#080808] p-3 text-xs">
              <span className="text-[#F4F1E8]">
                Confirm publishing official results to authenticated participants? Published results are immutable.
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={publishMutation.isPending}
                  onClick={async () => {
                    await publishMutation.mutateAsync();
                    setConfirmPublish(false);
                  }}
                >
                  Confirm Publish
                </Button>
                <Button size="sm" variant="outline" onClick={() => setConfirmPublish(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-[#30343B] bg-[#111111]">
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#A5A5A5]" />
              <input
                type="text"
                placeholder="Search team..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="rounded border border-[#30343B] bg-[#080808] pl-8 pr-3 py-1.5 text-xs text-[#F4F1E8]"
              />
            </div>

            <select
              value={qualificationStatus}
              onChange={(e) => {
                setQualificationStatus(e.target.value);
                setPage(1);
              }}
              className="rounded border border-[#30343B] bg-[#080808] px-2.5 py-1.5 font-mono text-xs text-[#F4F1E8]"
            >
              <option value="">All Qualification</option>
              <option value="PROJECTED_QUALIFIED">PROJECTED_QUALIFIED</option>
              <option value="PROJECTED_ELIMINATED">PROJECTED_ELIMINATED</option>
              <option value="QUALIFIED">QUALIFIED</option>
              <option value="ELIMINATED">ELIMINATED</option>
              <option value="DISQUALIFIED">DISQUALIFIED</option>
              <option value="NOT_PARTICIPATED">NOT_PARTICIPATED</option>
            </select>

            <select
              value={teamStatus}
              onChange={(e) => {
                setTeamStatus(e.target.value);
                setPage(1);
              }}
              className="rounded border border-[#30343B] bg-[#080808] px-2.5 py-1.5 font-mono text-xs text-[#F4F1E8]"
            >
              <option value="">All Statuses</option>
              <option value="REGISTERED">REGISTERED</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="EXPIRED">EXPIRED</option>
              <option value="DISQUALIFIED">DISQUALIFIED</option>
            </select>
          </div>
          <span className="font-mono text-xs text-[#A5A5A5]">
            {data.entries.total} matching teams
          </span>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#30343B] font-mono uppercase text-[#A5A5A5]">
                <tr>
                  <th className="py-2 pr-3">Rank</th>
                  <th className="py-2 pr-3">Team</th>
                  <th className="py-2 pr-3">Score</th>
                  <th className="py-2 pr-3">Solved</th>
                  <th className="py-2 pr-3">Clue</th>
                  <th className="py-2 pr-3">Active Elapsed</th>
                  <th className="py-2 pr-3">Attempts</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Qualification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#30343B]/60">
                {data.entries.items.map((e) => {
                  const isCutoff = e.rank !== null && e.rank === data.qualificationCount;
                  return (
                    <tr
                      key={e.teamId}
                      className={
                        isCutoff
                          ? 'border-b-2 border-[#E5B94E] hover:bg-[#111111]'
                          : 'hover:bg-[#111111]'
                      }
                    >
                      <td
                        className={
                          e.rank === 1
                            ? 'py-2.5 pr-3 font-mono font-bold text-[#E5B94E]'
                            : e.rank === 2
                              ? 'py-2.5 pr-3 font-mono font-bold text-[#A5A5A5]'
                              : e.rank === 3
                                ? 'py-2.5 pr-3 font-mono font-bold text-[#8C692D]'
                                : 'py-2.5 pr-3 font-mono font-semibold text-[#F4F1E8]'
                        }
                      >
                        {e.rank !== null ? `#${e.rank}` : '—'}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Link
                          to={`/admin/events/${eventId}/teams/${e.teamId}`}
                          className="font-medium text-[#F4F1E8] hover:text-[#E5B94E]"
                        >
                          {e.teamName}
                        </Link>
                        <div className="font-mono text-[11px] text-[#A5A5A5]">{e.teamCode}</div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-[#F4F1E8]">
                        {e.totalScore} / {e.maximumPossibleScore}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{e.solvedCount}</td>
                      <td className="py-2.5 pr-3 font-mono">{e.currentClueOrder}</td>
                      <td className="py-2.5 pr-3 font-mono text-[#A5A5A5]">
                        {e.lastCorrectSolveElapsedMs !== null
                          ? formatElapsedMs(e.lastCorrectSolveElapsedMs)
                          : '—'}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[#A5A5A5]">
                        {e.correctAttempts}/{e.totalAttempts}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge variant={e.teamStatus === 'DISQUALIFIED' ? 'danger' : 'muted'}>
                          {e.teamStatus}
                        </Badge>
                      </td>
                      <td className="py-2.5">
                        <Badge
                          variant={
                            e.qualificationStatus === 'QUALIFIED' ||
                            e.qualificationStatus === 'PROJECTED_QUALIFIED'
                              ? 'success'
                              : e.qualificationStatus === 'DISQUALIFIED'
                                ? 'danger'
                                : 'muted'
                          }
                        >
                          {e.qualificationStatus}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
