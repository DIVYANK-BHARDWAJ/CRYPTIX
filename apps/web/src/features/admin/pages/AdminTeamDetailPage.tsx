import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Ban, KeyRound, ShieldOff } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingState } from '@/components/common/loading-state';
import { useAdminTeamDetail, useTeamAdminAction } from '@/hooks/use-admin';
import { ApiClientError } from '@/lib/api-client';
import { formatElapsedMs, formatIstTimestamp } from '../format-ist';

interface TeamDetailData {
  id: string;
  teamName: string;
  teamCode: string;
  status: string;
  currentClueOrder: number;
  score: number;
  startedAt: string | null;
  completedAt: string | null;
  disqualifiedReason: string | null;
  solves: Array<{
    id: string;
    awardedPoints: number;
    firstCorrectAt: string;
    elapsedMilliseconds: number;
    clue: { order: number; title: string };
  }>;
  submissions: Array<{
    id: string;
    submittedAnswer: string;
    isCorrect: boolean;
    submittedAt: string;
    elapsedMilliseconds: number;
    clue: { order: number; title: string };
  }>;
}

export function AdminTeamDetailPage() {
  const { eventId, teamId } = useParams<{ eventId: string; teamId: string }>();
  const { data: raw, isLoading } = useAdminTeamDetail(teamId);
  const actionMutation = useTeamAdminAction(eventId ?? '');

  const [pendingAction, setPendingAction] = useState<
    'reset-credential' | 'revoke-sessions' | 'disqualify' | null
  >(null);
  const [reason, setReason] = useState('');
  const [newCredential, setNewCredential] = useState<string | null>(null);

  if (isLoading || !raw) {
    return <LoadingState label="Loading team dossier..." />;
  }

  const team = raw as unknown as TeamDetailData;

  const handleConfirm = async () => {
    if (!teamId || !pendingAction) return;
    const res = await actionMutation.mutateAsync({
      teamId,
      action: pendingAction,
      reason,
    });
    if (pendingAction === 'reset-credential' && typeof res.oneTimeCredential === 'string') {
      setNewCredential(res.oneTimeCredential);
    }
    setPendingAction(null);
    setReason('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#30343B] pb-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-[#F4F1E8]">{team.teamName}</h1>
            <Badge variant="default">{team.teamCode}</Badge>
            <Badge variant={team.status === 'DISQUALIFIED' ? 'danger' : 'blue'}>
              {team.status}
            </Badge>
          </div>
          <p className="mt-1 font-mono text-xs text-[#A5A5A5]">
            Score: {team.score} · Clue Order: {team.currentClueOrder} · Started:{' '}
            {formatIstTimestamp(team.startedAt)}
          </p>
        </div>

        <Link to={`/admin/events/${eventId}/teams`}>
          <Button variant="outline" size="sm">Back to Teams</Button>
        </Link>
      </div>

      {newCredential && (
        <div className="rounded-lg border border-[#39C98A]/40 bg-[#39C98A]/10 p-4 text-xs">
          <p className="font-semibold text-[#39C98A]">
            Credential reset complete. Previous sessions revoked. Copy new credential now:
          </p>
          <p className="mt-1 font-mono text-sm text-[#E5B94E]">{newCredential}</p>
        </div>
      )}

      <Card className="border-[#30343B] bg-[#111111]">
        <CardHeader>
          <CardTitle className="text-base">Operational Actions</CardTitle>
          <CardDescription>
            All actions require a mandatory reason and are recorded in the audit log.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <Button
              variant="secondary"
              onClick={() => setPendingAction('reset-credential')}
            >
              <KeyRound className="h-4 w-4" />
              Reset Credential
            </Button>
            <Button
              variant="outline"
              onClick={() => setPendingAction('revoke-sessions')}
            >
              <ShieldOff className="h-4 w-4" />
              Revoke Sessions
            </Button>
            {team.status !== 'DISQUALIFIED' && (
              <Button
                variant="destructive"
                onClick={() => setPendingAction('disqualify')}
              >
                <Ban className="h-4 w-4" />
                Disqualify Team
              </Button>
            )}
          </div>

          {pendingAction && (
            <div className="space-y-3 rounded border border-[#F0A93B]/40 bg-[#080808] p-4">
              <p className="font-mono text-xs uppercase text-[#E5B94E]">
                Confirm {pendingAction}
              </p>
              <input
                type="text"
                placeholder="Mandatory audit reason..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded border border-[#30343B] bg-[#111111] px-3 py-2 text-sm text-[#F4F1E8]"
              />
              {actionMutation.isError && (
                <p className="text-xs text-[#E05252]">
                  {actionMutation.error instanceof ApiClientError
                    ? actionMutation.error.message
                    : 'Action failed'}
                </p>
              )}
              <div className="flex gap-2">
                <Button
                  variant={pendingAction === 'disqualify' ? 'destructive' : 'default'}
                  disabled={reason.trim().length < 3 || actionMutation.isPending}
                  onClick={() => void handleConfirm()}
                >
                  Confirm
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setPendingAction(null);
                    setReason('');
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-[#30343B] bg-[#111111]">
          <CardHeader>
            <CardTitle className="text-base">Immutable Solves ({team.solves.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {team.solves.length === 0 ? (
              <p className="text-xs text-[#A5A5A5]">No solves recorded yet.</p>
            ) : (
              team.solves.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded border border-[#30343B] bg-[#080808] px-3 py-2 text-xs"
                >
                  <span>
                    #{s.clue.order} {s.clue.title} (+{s.awardedPoints} pts)
                  </span>
                  <span className="font-mono text-[#A5A5A5]">
                    {formatElapsedMs(s.elapsedMilliseconds)} · {formatIstTimestamp(s.firstCorrectAt)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="border-[#30343B] bg-[#111111]">
          <CardHeader>
            <CardTitle className="text-base">
              Submission Timeline ({team.submissions.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 max-h-96 overflow-y-auto">
            {team.submissions.length === 0 ? (
              <p className="text-xs text-[#A5A5A5]">No submissions recorded yet.</p>
            ) : (
              team.submissions.map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-center justify-between gap-2 rounded border border-[#30343B] bg-[#080808] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-[#A5A5A5]">#{sub.clue.order}</span>{' '}
                    <span className="font-mono text-[#F4F1E8]">{sub.submittedAnswer}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant={sub.isCorrect ? 'success' : 'danger'}>
                      {sub.isCorrect ? 'CORRECT' : 'INCORRECT'}
                    </Badge>
                    <span className="font-mono text-[11px] text-[#A5A5A5]">
                      {formatIstTimestamp(sub.submittedAt)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
