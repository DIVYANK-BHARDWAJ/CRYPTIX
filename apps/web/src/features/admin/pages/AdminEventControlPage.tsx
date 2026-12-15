import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Pause, Play, RefreshCw, ShieldAlert, Square, Undo2, XCircle } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingState } from '@/components/common/loading-state';
import { ServerTimer } from '@/components/common/server-timer';
import { useAdminDashboard, useEventLifecycleAction } from '@/hooks/use-admin';
import { ApiClientError } from '@/lib/api-client';
import { formatIstTimestamp } from '../format-ist';

export function AdminEventControlPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { data, isLoading, refetch } = useAdminDashboard(eventId, true);
  const lifecycleMutation = useEventLifecycleAction(eventId ?? '');

  const [reason, setReason] = useState('');
  const [confirmAction, setConfirmAction] = useState<
    'start' | 'pause' | 'end' | 'cancel' | 'return-to-draft' | null
  >(null);

  if (isLoading || !data) {
    return <LoadingState label="Loading event control state..." />;
  }

  const { event, timing, readiness } = data;

  const executeAction = async (
    action: 'prepare' | 'return-to-draft' | 'start' | 'pause' | 'resume' | 'end' | 'cancel',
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
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#253142] pb-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-[#E2E8F0]">Event Control</h1>
            <Badge variant={event.status === 'LIVE' ? 'success' : 'blue'}>{event.status}</Badge>
          </div>
          <p className="mt-1 font-mono text-xs text-[#94A3B8]">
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
        <div className="rounded border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-3 text-xs text-[#EF4444]">
          {lifecycleMutation.error instanceof ApiClientError
            ? `${lifecycleMutation.error.errorCode}: ${lifecycleMutation.error.message}`
            : 'Operation failed'}
        </div>
      )}

      <Card className="border-[#253142] bg-[#111B2A]">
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
          </div>

          {confirmAction && (
            <div className="space-y-3 rounded-lg border border-[#F59E0B]/40 bg-[#080C14] p-4">
              <p className="text-sm font-medium text-[#E2E8F0]">
                Confirm action: <span className="font-mono uppercase text-[#22D3EE]">{confirmAction}</span>
              </p>
              {(confirmAction === 'pause' || confirmAction === 'end' || confirmAction === 'cancel') && (
                <div>
                  <label className="mb-1 block font-mono text-xs uppercase text-[#94A3B8]">
                    Mandatory Reason (min 3 chars)
                  </label>
                  <input
                    type="text"
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Operational reason for audit log..."
                    className="w-full rounded border border-[#253142] bg-[#111B2A] px-3 py-2 text-sm text-[#E2E8F0]"
                  />
                </div>
              )}
              <div className="flex gap-2">
                <Button
                  variant={confirmAction === 'start' ? 'default' : 'destructive'}
                  disabled={
                    lifecycleMutation.isPending ||
                    ((confirmAction === 'pause' || confirmAction === 'end' || confirmAction === 'cancel') &&
                      reason.trim().length < 3)
                  }
                  onClick={() => void executeAction(confirmAction)}
                >
                  Confirm {confirmAction}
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

      <Card className="border-[#253142] bg-[#111B2A]">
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
              className="flex items-center justify-between gap-3 rounded border border-[#253142] bg-[#080C14] px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2.5">
                {item.status === 'PASS' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" />
                ) : item.status === 'WARN' ? (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-[#F59E0B]" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0 text-[#EF4444]" />
                )}
                <span className="font-mono text-[#94A3B8]">{item.code}</span>
                <span className="text-[#E2E8F0]">{item.message}</span>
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
