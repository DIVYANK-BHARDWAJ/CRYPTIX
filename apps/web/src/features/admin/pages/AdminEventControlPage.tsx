import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  Lock,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Square,
  Undo2,
  Unlock,
  XCircle,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingState } from '@/components/common/loading-state';
import { ServerTimer } from '@/components/common/server-timer';
import {
  useAdminDashboard,
  useCloseQuestion,
  useEventLifecycleAction,
  useQuestionControl,
  useReleaseQuestion,
} from '@/hooks/use-admin';
import { ApiClientError, getApiBaseUrl } from '@/lib/api-client';
import { formatIstTimestamp } from '../format-ist';

export function AdminEventControlPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { data, isLoading, refetch } = useAdminDashboard(eventId, true);
  const lifecycleMutation = useEventLifecycleAction(eventId ?? '');
  const isEventLiveOrPaused = data?.event.status === 'LIVE' || data?.event.status === 'PAUSED';
  const { data: questionControl } = useQuestionControl(eventId, isEventLiveOrPaused);
  const releaseMutation = useReleaseQuestion(eventId ?? '');
  const closeMutation = useCloseQuestion(eventId ?? '');
  const [confirmCloseClueId, setConfirmCloseClueId] = useState<string | null>(null);

  const [reason, setReason] = useState('');
  const [confirmAction, setConfirmAction] = useState<
    'start' | 'pause' | 'end' | 'cancel' | 'return-to-draft' | 'reset' | 'hard-reset' | null
  >(null);

  if (isLoading || !data) {
    return <LoadingState label="Loading event control state..." />;
  }

  const { event, timing, readiness } = data;

  const executeAction = async (
    action:
      | 'prepare'
      | 'return-to-draft'
      | 'start'
      | 'pause'
      | 'resume'
      | 'end'
      | 'cancel'
      | 'reset'
      | 'hard-reset',
  ) => {
    await lifecycleMutation.mutateAsync({
      action,
      reason: reason.trim() || undefined,
    });
    setConfirmAction(null);
    setReason('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#30343B] pb-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-[#F4F1E8]">Event Control</h1>
            <Badge variant={event.status === 'LIVE' ? 'success' : 'blue'}>{event.status}</Badge>
          </div>
          <p className="mt-1 font-mono text-xs text-[#A5A5A5]">
            Started: {formatIstTimestamp(event.startedAt)} · Effective Deadline: {formatIstTimestamp(event.endsAt)}
          </p>
        </div>
        <ServerTimer
          serverNow={timing.serverNow}
          remainingMilliseconds={timing.remainingMilliseconds}
          eventStatus={timing.status}
        />
      </div>

      {lifecycleMutation.isError && (
        <div className="rounded border border-[#E05252]/40 bg-[#E05252]/10 px-4 py-3 text-xs text-[#E05252]">
          {lifecycleMutation.error instanceof ApiClientError
            ? `${lifecycleMutation.error.errorCode}: ${lifecycleMutation.error.message}`
            : 'Operation failed'}
        </div>
      )}

      <Card className="border-[#30343B] bg-[#111111]">
        <CardHeader>
          <CardTitle className="text-base">Lifecycle Controls</CardTitle>
          <CardDescription>
            Authoritative state transitions execute inside PostgreSQL transactions with exclusive event locking.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            {event.status === 'DRAFT' && (
              <>
                <Button
                  onClick={() => void executeAction('prepare')}
                  disabled={!readiness.ready || lifecycleMutation.isPending}
                >
                  Prepare Event
                </Button>
                <Link to={`/admin/events/${event.id}/settings`}>
                  <Button variant="outline">Edit Configuration</Button>
                </Link>
                <Button
                  variant="destructive"
                  onClick={() => setConfirmAction('cancel')}
                  disabled={lifecycleMutation.isPending}
                >
                  Cancel Event
                </Button>
              </>
            )}

            {event.status === 'READY' && (
              <>
                <Button
                  onClick={() => setConfirmAction('start')}
                  disabled={lifecycleMutation.isPending}
                >
                  <Play className="h-4 w-4" />
                  Start Competition
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setConfirmAction('return-to-draft')}
                  disabled={lifecycleMutation.isPending}
                >
                  <Undo2 className="h-4 w-4" />
                  Return to Draft
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => setConfirmAction('cancel')}
                  disabled={lifecycleMutation.isPending}
                >
                  Cancel Event
                </Button>
              </>
            )}

            {event.status === 'LIVE' && (
              <>
                <Button
                  variant="secondary"
                  onClick={() => setConfirmAction('pause')}
                  disabled={lifecycleMutation.isPending}
                >
                  <Pause className="h-4 w-4" />
                  Pause Competition
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => setConfirmAction('end')}
                  disabled={lifecycleMutation.isPending}
                >
                  <Square className="h-4 w-4" />
                  End Competition
                </Button>
              </>
            )}

            {event.status === 'PAUSED' && (
              <>
                <Button
                  onClick={() => void executeAction('resume')}
                  disabled={lifecycleMutation.isPending}
                >
                  <Play className="h-4 w-4" />
                  Resume Competition
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => setConfirmAction('end')}
                  disabled={lifecycleMutation.isPending}
                >
                  <Square className="h-4 w-4" />
                  End Competition
                </Button>
              </>
            )}

            {event.status === 'FINISHED' && (
              <Link to={`/admin/events/${event.id}/exports`}>
                <Button variant="secondary">Export Operational Results</Button>
              </Link>
            )}

            <Button
              variant="destructive"
              onClick={() => setConfirmAction('reset')}
              disabled={lifecycleMutation.isPending}
            >
              <RotateCcw className="h-4 w-4" />
              Reset Event &amp; Wipe Teams
            </Button>
            <Button
              variant="destructive"
              onClick={() => setConfirmAction('hard-reset')}
              disabled={lifecycleMutation.isPending}
            >
              <RotateCcw className="h-4 w-4" />
              Hard Reset Everything (Incl. Audit Logs)
            </Button>
          </div>

          {confirmAction && (
            <div className="space-y-3 rounded-lg border border-[#F0A93B]/40 bg-[#080808] p-4">
              <p className="text-sm font-medium text-[#F4F1E8]">
                Confirm action: <span className="font-mono uppercase text-[#E5B94E]">{confirmAction}</span>
              </p>
              {confirmAction === 'reset' && (
                <p className="text-xs text-[#E05252]">
                  This will permanently delete all teams, members, active sessions, submissions, solves,
                  generated variants, and results for this event, and return the event to DRAFT
                  (challenge questions and bank are preserved).
                </p>
              )}
              {confirmAction === 'hard-reset' && (
                <p className="text-xs text-[#E05252]">
                  This will permanently delete EVERYTHING for this event — all teams, members, active
                  sessions, submissions, solves, generated variants, results, pauses, AND all event
                  audit logs — returning the event to DRAFT (challenge questions and bank are preserved).
                </p>
              )}
              {(confirmAction === 'pause' ||
                confirmAction === 'end' ||
                confirmAction === 'cancel' ||
                confirmAction === 'reset') && (
                <div>
                  <label className="mb-1 block font-mono text-xs uppercase text-[#A5A5A5]">
                    Mandatory Reason (min 3 chars)
                  </label>
                  <input
                    type="text"
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Operational reason for audit log..."
                    className="w-full rounded border border-[#30343B] bg-[#111111] px-3 py-2 text-sm text-[#F4F1E8]"
                  />
                </div>
              )}
              <div className="flex gap-2">
                <Button
                  variant={confirmAction === 'start' ? 'default' : 'destructive'}
                  disabled={
                    lifecycleMutation.isPending ||
                    ((confirmAction === 'pause' ||
                      confirmAction === 'end' ||
                      confirmAction === 'cancel' ||
                      confirmAction === 'reset') &&
                      reason.trim().length < 3)
                  }
                  onClick={() => void executeAction(confirmAction)}
                >
                  Confirm{' '}
                  {confirmAction === 'reset'
                    ? 'Reset & Wipe Teams'
                    : confirmAction === 'hard-reset'
                      ? 'Hard Reset Everything'
                      : confirmAction}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setConfirmAction(null);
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

      <Card className="border-[#30343B] bg-[#111111]">
        <CardHeader className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <CardTitle className="text-base">Question Control Centre</CardTitle>
            <CardDescription>
              Sequentially release and close investigation challenges. Closing a question assigns 0
              marks to unsolved teams without eliminating them.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={`${getApiBaseUrl()}/admin/events/${event.id}/export/timing-matrix`}
              target="_blank"
              rel="noreferrer"
            >
              <Button variant="outline" size="sm">
                <Download className="h-3.5 w-3.5" />
                Timing Matrix CSV
              </Button>
            </a>
            <a
              href={`${getApiBaseUrl()}/admin/events/${event.id}/export/per-question-results`}
              target="_blank"
              rel="noreferrer"
            >
              <Button variant="outline" size="sm">
                <Download className="h-3.5 w-3.5" />
                Per-Question CSV
              </Button>
            </a>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {(releaseMutation.isError || closeMutation.isError) && (
            <div className="rounded border border-[#E05252]/40 bg-[#E05252]/10 px-3 py-2 text-xs text-[#E05252]">
              {releaseMutation.error instanceof ApiClientError
                ? `${releaseMutation.error.errorCode}: ${releaseMutation.error.message}`
                : closeMutation.error instanceof ApiClientError
                  ? `${closeMutation.error.errorCode}: ${closeMutation.error.message}`
                  : 'Question control action failed'}
            </div>
          )}

          {!questionControl ? (
            <p className="text-xs text-[#A5A5A5]">Loading question control state...</p>
          ) : (
            <div className="space-y-2">
              {questionControl.questions.map((clue) => {
                const isReleased = clue.releaseStatus === 'RELEASED';
                const isClosed = clue.releaseStatus === 'CLOSED';
                const isLocked = clue.releaseStatus === 'LOCKED';
                const activeReleasedExists = Boolean(questionControl.currentlyReleasedClueId);
                const canRelease =
                  isLocked &&
                  !activeReleasedExists &&
                  (event.status === 'LIVE' || event.status === 'PAUSED') &&
                  clue.publicationStatus === 'PUBLISHED';

                return (
                  <div
                    key={clue.clueId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded border border-[#30343B] bg-[#080808] px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[#E5B94E]">
                          Q{String(clue.order).padStart(2, '0')}
                        </span>
                        <span className="font-medium text-[#F4F1E8]">{clue.title}</span>
                        <Badge
                          variant={
                            isReleased ? 'success' : isClosed ? 'muted' : 'default'
                          }
                        >
                          {clue.releaseStatus}
                        </Badge>
                        <span className="font-mono text-[11px] text-[#A5A5A5]">
                          {clue.points} pts
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-[#858585]">
                        Solved: {clue.solvedTeams}/{clue.eligibleTeams} · Unsolved:{' '}
                        {clue.unsolvedTeams}
                        {clue.releasedAt && ` · Released: ${formatIstTimestamp(clue.releasedAt)}`}
                        {clue.closedAt && ` · Closed: ${formatIstTimestamp(clue.closedAt)}`}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {isLocked && (
                        <Button
                          size="sm"
                          disabled={!canRelease || releaseMutation.isPending}
                          onClick={() => void releaseMutation.mutateAsync(clue.clueId)}
                        >
                          <Unlock className="h-3.5 w-3.5" />
                          Release
                        </Button>
                      )}
                      {isReleased && confirmCloseClueId !== clue.clueId && (
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={closeMutation.isPending}
                          onClick={() => setConfirmCloseClueId(clue.clueId)}
                        >
                          <Lock className="h-3.5 w-3.5" />
                          Close Question
                        </Button>
                      )}
                      {isReleased && confirmCloseClueId === clue.clueId && (
                        <div className="flex flex-wrap items-center gap-2 rounded border border-[#F0A93B]/50 bg-[#14120C] px-2.5 py-1.5">
                          <span className="text-[11px] text-[#F0A93B]">
                            {clue.unsolvedTeams} team(s) unsolved (0 marks). Close?
                          </span>
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={closeMutation.isPending}
                            onClick={async () => {
                              await closeMutation.mutateAsync(clue.clueId);
                              setConfirmCloseClueId(null);
                            }}
                          >
                            Confirm Close
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setConfirmCloseClueId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-[#30343B] bg-[#111111]">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">Competition Readiness Checklist</CardTitle>
            <CardDescription>
              All blocking checks must pass before preparing or starting the competition.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Re-check
          </Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {readiness.checks.map((item) => (
            <div
              key={item.code}
              className="flex items-center justify-between gap-3 rounded border border-[#30343B] bg-[#080808] px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2.5">
                {item.status === 'PASS' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#39C98A]" />
                ) : item.status === 'WARN' ? (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-[#F0A93B]" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0 text-[#E05252]" />
                )}
                <span className="font-mono text-[#A5A5A5]">{item.code}</span>
                <span className="text-[#F4F1E8]">{item.message}</span>
              </div>
              <Badge
                variant={
                  item.status === 'PASS' ? 'success' : item.status === 'WARN' ? 'warning' : 'danger'
                }
              >
                {item.status}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
