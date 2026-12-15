import { Link, useOutletContext } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, ShieldAlert, Users } from 'lucide-react';
import type { AdminEventDto } from '@cryptix/shared';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/common/loading-state';
import { ServerTimer } from '@/components/common/server-timer';
import { useAdminDashboard } from '@/hooks/use-admin';
import { formatElapsedMs, formatIstTimestamp } from '../format-ist';

export function AdminOverviewPage() {
  const { activeEvent } = useOutletContext<{ activeEvent?: AdminEventDto }>();
  const isLive = activeEvent?.status === 'LIVE' || activeEvent?.status === 'PAUSED';
  const { data, isLoading, isError, dataUpdatedAt, refetch } = useAdminDashboard(
    activeEvent?.id,
    isLive,
  );

  if (!activeEvent) {
    return (
      <Card className="border-[#253142] bg-[#111B2A]">
        <CardHeader>
          <CardTitle>No Competition Selected</CardTitle>
          <CardDescription>
            Create your first competition to configure teams, challenges, and event controls.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link to="/admin/events/new">
            <Button>Create Competition</Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (isLoading && !data) {
    return <LoadingState label="Loading command center telemetry..." />;
  }

  const maxSolves = Math.max(
    1,
    ...(data?.clueCompletion.map((c) => c.solveCount) ?? [1]),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#253142] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#E2E8F0]">
            {data?.event.name ?? activeEvent.name}
          </h1>
          <p className="mt-1 font-mono text-xs text-[#94A3B8]">
            Last refreshed:{' '}
            {dataUpdatedAt ? formatIstTimestamp(new Date(dataUpdatedAt).toISOString()) : '—'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {data?.timing && (
            <ServerTimer
              serverNow={data.timing.serverNow}
              remainingMilliseconds={data.timing.remainingMilliseconds}
              eventStatus={data.timing.status}
            />
          )}
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {isError && (
        <div className="flex items-center gap-2 rounded border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-2.5 text-xs text-[#F59E0B]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            Dashboard polling failed. Displaying last verified snapshot — verify network or API status.
          </span>
        </div>
      )}

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="border-[#253142] bg-[#111B2A]">
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between text-xs uppercase font-mono">
                  <span>Teams</span>
                  <Users className="h-4 w-4 text-[#22D3EE]" />
                </CardDescription>
                <CardTitle className="font-mono text-2xl">{data.metrics.totalTeams}</CardTitle>
              </CardHeader>
              <CardContent className="font-mono text-xs text-[#94A3B8]">
                Active (5m): {data.metrics.recentlyActiveTeams} · Completed: {data.metrics.completedTeams} · Disq: {data.metrics.disqualifiedTeams}
              </CardContent>
            </Card>

            <Card className="border-[#253142] bg-[#111B2A]">
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between text-xs uppercase font-mono">
                  <span>Submissions</span>
                  <Clock className="h-4 w-4 text-[#3B82F6]" />
                </CardDescription>
                <CardTitle className="font-mono text-2xl">{data.metrics.totalSubmissions}</CardTitle>
              </CardHeader>
              <CardContent className="font-mono text-xs text-[#94A3B8]">
                Correct: {data.metrics.correctSubmissions} · Incorrect: {data.metrics.incorrectSubmissions}
              </CardContent>
            </Card>

            <Card className="border-[#253142] bg-[#111B2A]">
              <CardHeader className="pb-2">
                <CardDescription className="text-xs uppercase font-mono">
                  Challenges
                </CardDescription>
                <CardTitle className="font-mono text-2xl">
                  {data.metrics.publishedClues} / {data.event.expectedClueCount}
                </CardTitle>
              </CardHeader>
              <CardContent className="font-mono text-xs text-[#94A3B8]">
                Published: {data.metrics.publishedClues} · Draft: {data.metrics.draftClues}
              </CardContent>
            </Card>

            <Card className="border-[#253142] bg-[#111B2A]">
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between text-xs uppercase font-mono">
                  <span>Readiness</span>
                  {data.readiness.ready ? (
                    <CheckCircle2 className="h-4 w-4 text-[#22C55E]" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-[#F59E0B]" />
                  )}
                </CardDescription>
                <CardTitle className="font-mono text-xl">
                  {data.readiness.ready ? 'READY' : 'ACTION NEEDED'}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs">
                <Link
                  to={`/admin/events/${data.event.id}/control`}
                  className="font-mono text-[#22D3EE] hover:underline"
                >
                  Open Event Control →
                </Link>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="border-[#253142] bg-[#111B2A]">
              <CardHeader>
                <CardTitle className="text-base">Challenge Analytics</CardTitle>
                <CardDescription>
                  Completion rate among teams that unlocked each challenge &amp; median solve time
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {(data.analytics?.challengeMetrics ?? []).length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">No challenges configured yet.</p>
                ) : (
                  (data.analytics?.challengeMetrics ?? []).map((m) => {
                    const pct = Math.round((m.solveCount / maxSolves) * 100);
                    return (
                      <div key={m.clueId} className="space-y-1">
                        <div className="flex flex-wrap justify-between gap-2 font-mono text-xs">
                          <span className="truncate text-[#E2E8F0]">
                            #{m.order} {m.title}
                          </span>
                          <span className="text-[#94A3B8]">
                            <span className="text-[#22D3EE]">{m.solveCount}/{m.reachedCount}</span> ({m.completionRatePct}%) · {m.incorrectCount} wrong
                            {m.medianSolveDurationMs !== null
                              ? ` · med ${formatElapsedMs(m.medianSolveDurationMs)}`
                              : ''}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded bg-[#080C14]">
                          <div
                            className="h-full bg-[#22D3EE] transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}

                {data.analytics?.scoreDistribution && (
                  <div className="pt-3 border-t border-[#253142]">
                    <p className="mb-2 font-mono text-[11px] uppercase text-[#94A3B8]">
                      Score Distribution
                    </p>
                    <div className="grid grid-cols-5 gap-2 text-center font-mono text-xs">
                      {data.analytics.scoreDistribution.map((b) => (
                        <div key={b.bucket} className="rounded border border-[#253142] bg-[#080C14] p-2">
                          <div className="text-sm font-bold text-[#22D3EE]">{b.count}</div>
                          <div className="text-[10px] text-[#94A3B8]">{b.bucket}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="border-[#253142] bg-[#111B2A]">
              <CardHeader>
                <CardTitle className="text-base">Recent Operational Activity</CardTitle>
                <CardDescription>Latest audited actions for this event</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {data.recentAudit.length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">No audit entries recorded yet.</p>
                ) : (
                  data.recentAudit.slice(0, 8).map((log) => (
                    <div
                      key={log.id}
                      className="flex items-start justify-between gap-2 rounded border border-[#253142] bg-[#080C14] px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <Badge variant={log.actorType === 'SYSTEM' ? 'warning' : 'default'}>
                            {log.actorType === 'SYSTEM' ? 'SYSTEM' : log.adminUsername ?? 'ADMIN'}
                          </Badge>
                          <span className="font-mono text-[#E2E8F0]">{log.action}</span>
                        </div>
                        {log.reason && (
                          <p className="mt-1 text-[#94A3B8]">{log.reason}</p>
                        )}
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-[#94A3B8]">
                        {formatIstTimestamp(log.occurredAt)}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
