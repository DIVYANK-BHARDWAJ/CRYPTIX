import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  LogOut,
  PauseCircle,
  RefreshCw,
  Send,
  ShieldAlert,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type { SubmitAnswerResponse } from '@cryptix/shared';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingState } from '@/components/common/loading-state';
import {
  CompetitionTimer,
  formatCompetitionDuration,
} from '@/components/common/competition-timer';
import { EvidenceResourceCard } from '@/components/common/evidence-resource-card';
import { useTeamLogout, useTeamMe } from '@/hooks/use-auth';
import {
  useBroadcastProgressSync,
  useCurrentClue,
  useEventStatus,
  useSubmitAnswer,
  useTeamNotebook,
  useTeamProgress,
} from '@/hooks/use-gameplay';
import { ApiClientError } from '@/lib/api-client';
import { cn } from '@/lib/utils';

export function InvestigationWorkspacePage() {
  const navigate = useNavigate();
  const { data: team, isLoading: teamLoading } = useTeamMe();
  const logoutMutation = useTeamLogout();

  useBroadcastProgressSync(Boolean(team));

  const {
    data: clueData,
    isLoading: clueLoading,
    isError: clueError,
    refetch: refetchClue,
    dataUpdatedAt,
  } = useCurrentClue(Boolean(team));
  const { data: progress, refetch: refetchProgress } = useTeamProgress(Boolean(team));
  const { data: eventStatus, refetch: refetchEvent } = useEventStatus(true);
  const { data: notebook } = useTeamNotebook(Boolean(team));
  const submitMutation = useSubmitAnswer();

  const [answer, setAnswer] = useState('');
  const [structuredAnswers, setStructuredAnswers] = useState<Record<string, string>>({});
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [pendingRequestId, setPendingRequestId] = useState<string | null>(null);
  const [lastOutcome, setLastOutcome] = useState<SubmitAnswerResponse | null>(null);
  const [timerExpiredLocally, setTimerExpiredLocally] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void refetchEvent();
      void refetchClue();
      void refetchProgress();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refetchEvent, refetchClue, refetchProgress]);

  useEffect(() => {
    if (!clueData) return;
    if (clueData.status === 'WAITING') {
      navigate('/play/lobby', { replace: true });
    } else if (clueData.status === 'FINISHED') {
      navigate('/play/completed', { replace: true });
    }
  }, [clueData, navigate]);

  const handleResync = useCallback(() => {
    void refetchEvent();
    void refetchClue();
    void refetchProgress();
  }, [refetchEvent, refetchClue, refetchProgress]);

  const activeClueId = clueData?.clue?.id;
  useEffect(() => {
    if (activeClueId) {
      setAnswer('');
      setStructuredAnswers({});
      setPendingRequestId(null);
      setLastOutcome(null);
    }
  }, [activeClueId]);

  if (teamLoading) {
    return <LoadingState label="Restoring authenticated session..." />;
  }

  if (!team) {
    return <Navigate to="/play/login" replace />;
  }

  const handleLogout = async () => {
    await logoutMutation.mutateAsync();
    navigate('/play/login');
  };

  const handleAnswerChange = (val: string) => {
    setAnswer(val);
    setPendingRequestId(null);
  };

  const handleStructuredChange = (fieldKey: string, val: string) => {
    setStructuredAnswers((prev) => ({ ...prev, [fieldKey]: val }));
    setPendingRequestId(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clueData?.clue || submitMutation.isPending || timerExpiredLocally) return;

    const requestId = pendingRequestId ?? crypto.randomUUID();
    setPendingRequestId(requestId);
    const hasFields = (clueData.clue.answerFields?.length ?? 0) > 0;

    try {
      const result = await submitMutation.mutateAsync(
        hasFields
          ? { clueId: clueData.clue.id, answers: structuredAnswers, requestId }
          : { clueId: clueData.clue.id, answer, requestId },
      );
      setLastOutcome(result);
      if (result.result === 'CORRECT') {
        setAnswer('');
        setStructuredAnswers({});
        setPendingRequestId(null);
      } else if (result.result === 'FINISHED') {
        setAnswer('');
        setStructuredAnswers({});
        setPendingRequestId(null);
        navigate('/play/completed', { replace: true });
      }
    } catch {
      // Keep pendingRequestId for safe idempotent retry
    }
  };

  const totalChallenges = clueData?.clue?.totalClues ?? progress?.totalClues ?? 10;
  const solvedCount = progress?.solvedCount ?? clueData?.team.solvedCount ?? 0;
  const currentOrder = progress?.currentClueOrder ?? solvedCount + 1;
  const currentScore = progress?.score ?? clueData?.team.score ?? team.score;
  const maxScore = progress?.maximumPossibleScore ?? eventStatus?.maximumPossibleScore ?? 1000;

  return (
    <div className="space-y-6">
      {/* Top Command Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#253142] bg-[#0D1420] p-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg font-bold tracking-tight text-[#E2E8F0]">
              {clueData?.team.teamName ?? team.teamName}
            </h1>
            <Badge variant="default">{team.teamCode}</Badge>
            <span className="font-mono text-xs text-[#94A3B8]">
              {eventStatus?.eventName ?? 'Investigation'}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-xs text-[#94A3B8]">
            <span>
              SCORE: <strong className="text-[#22D3EE]">{currentScore}</strong> / {maxScore}
            </span>
            <span>·</span>
            <span>
              SOLVED: <strong className="text-[#E2E8F0]">{solvedCount}</strong> / {totalChallenges}
            </span>
            {progress?.participantRankVisible && progress.currentRank !== null && (
              <>
                <span>·</span>
                <span>
                  RANK: <strong className="text-[#22C55E]">#{progress.currentRank}</strong>
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {clueData?.timing && (
            <CompetitionTimer
              serverNow={clueData.timing.serverNow}
              remainingMilliseconds={clueData.timing.remainingMilliseconds}
              eventStatus={clueData.timing.eventStatus}
              onResyncNeeded={handleResync}
              onZeroReached={() => {
                setTimerExpiredLocally(true);
                handleResync();
              }}
            />
          )}

          <Badge variant={isOnline && !clueError ? 'success' : 'warning'}>
            {isOnline && !clueError ? (
              <>
                <Wifi className="mr-1 h-3 w-3" /> SYNCED
              </>
            ) : (
              <>
                <WifiOff className="mr-1 h-3 w-3" /> RECONNECTING
              </>
            )}
          </Badge>

          <Button
            variant="outline"
            size="sm"
            onClick={handleLogout}
            disabled={logoutMutation.isPending}
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </Button>
        </div>
      </div>

      {(!isOnline || clueError) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-2.5 text-xs text-[#F59E0B]"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Connection interrupted. Last sync:{' '}
            {dataUpdatedAt ? new Date(dataUpdatedAt).toLocaleTimeString() : '—'}. Points cannot be awarded offline.
          </span>
          <Button size="sm" variant="outline" onClick={handleResync}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry Sync
          </Button>
        </div>
      )}

      {clueLoading ? (
        <LoadingState label="Decrypting authorized investigation dossier..." />
      ) : clueData?.status === 'DISQUALIFIED' ? (
        <Card className="border-[#EF4444]/40 bg-[#111B2A]">
          <CardHeader>
            <Badge variant="danger" className="w-fit">ACCESS RESTRICTED</Badge>
            <CardTitle className="mt-2 flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-[#EF4444]" />
              Competition Access Restricted
            </CardTitle>
            <CardDescription className="text-[#94A3B8]">
              Your team&apos;s competition access has been restricted by the organizers. Please
              contact the event administration team.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : clueData?.status === 'EXPIRED' ? (
        <Card className="border-[#F59E0B]/40 bg-[#111B2A]">
          <CardHeader>
            <Badge variant="warning" className="w-fit">COMPETITION CONCLUDED</Badge>
            <CardTitle className="mt-2 text-xl">Competition Time Expired</CardTitle>
            <CardDescription className="text-[#94A3B8]">
              The global competition clock has concluded. Qualification depends on official rankings.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3 font-mono text-xs">
              <div className="rounded border border-[#253142] bg-[#080C14] p-3">
                <div className="text-[#94A3B8]">FINAL RECORDED SCORE</div>
                <div className="mt-1 text-lg font-bold text-[#22D3EE]">
                  {currentScore} / {maxScore}
                </div>
              </div>
              <div className="rounded border border-[#253142] bg-[#080C14] p-3">
                <div className="text-[#94A3B8]">SOLVED CHALLENGES</div>
                <div className="mt-1 text-lg font-bold text-[#E2E8F0]">
                  {solvedCount} / {totalChallenges}
                </div>
              </div>
              <div className="rounded border border-[#253142] bg-[#080C14] p-3">
                <div className="text-[#94A3B8]">OFFICIAL RESULTS</div>
                <div className="mt-1 text-sm font-semibold text-[#E2E8F0]">
                  {progress?.resultsPublished ? (
                    <Button size="sm" onClick={() => navigate('/play/results')}>
                      View Official Result
                    </Button>
                  ) : (
                    'Pending Publication'
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-4">
          {/* Sequential Progress Rail */}
          <aside className="space-y-4 lg:col-span-1">
            <Card className="border-[#253142] bg-[#111B2A]">
              <CardHeader className="pb-3">
                <CardTitle className="font-mono text-xs uppercase tracking-wider text-[#94A3B8]">
                  Investigation Sequence
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {Array.from({ length: totalChallenges }, (_, idx) => {
                  const num = idx + 1;
                  const state =
                    num < currentOrder
                      ? 'COMPLETED'
                      : num === currentOrder
                        ? 'CURRENT'
                        : 'LOCKED';
                  return (
                    <div
                      key={num}
                      className={cn(
                        'flex items-center justify-between rounded border px-3 py-2 font-mono text-xs',
                        state === 'CURRENT'
                          ? 'border-[#22D3EE]/50 bg-[#22D3EE]/10 text-[#22D3EE]'
                          : state === 'COMPLETED'
                            ? 'border-[#22C55E]/30 bg-[#22C55E]/5 text-[#22C55E]'
                            : 'border-[#253142] bg-[#080C14] text-[#94A3B8]/60',
                      )}
                    >
                      <span>{String(num).padStart(2, '0')}</span>
                      <span className="flex items-center gap-1.5 text-[11px]">
                        {state === 'COMPLETED' && (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Completed
                          </>
                        )}
                        {state === 'CURRENT' && 'Current'}
                        {state === 'LOCKED' && (
                          <>
                            <Lock className="h-3 w-3" /> Locked
                          </>
                        )}
                      </span>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <Card className="border-[#253142] bg-[#111B2A]">
              <CardHeader className="pb-2">
                <CardTitle className="font-mono text-xs uppercase tracking-wider text-[#94A3B8]">
                  Team Telemetry
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 font-mono text-xs text-[#94A3B8]">
                <div className="flex justify-between">
                  <span>Correct</span>
                  <span className="text-[#22C55E]">{progress?.correctAttempts ?? solvedCount}</span>
                </div>
                <div className="flex justify-between">
                  <span>Incorrect</span>
                  <span className="text-[#E2E8F0]">{progress?.incorrectAttempts ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span>Active Elapsed</span>
                  <span className="text-[#E2E8F0]">
                    {formatCompetitionDuration(progress?.activeElapsedMilliseconds ?? 0)}
                  </span>
                </div>
              </CardContent>
            </Card>
          </aside>

          {/* Main Investigation Area */}
          <div className="space-y-6 lg:col-span-3">
            {clueData?.status === 'PAUSED' && (
              <Card className="border-[#F59E0B]/40 bg-[#F59E0B]/10">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base text-[#F59E0B]">
                    <PauseCircle className="h-5 w-5" />
                    Investigation Temporarily Paused
                  </CardTitle>
                  <CardDescription className="text-[#E2E8F0]">
                    Investigation temporarily paused by the organizers. Your progress and remaining
                    competition time are preserved. Gameplay will resume automatically when the
                    event becomes LIVE.
                  </CardDescription>
                </CardHeader>
              </Card>
            )}

            {clueData?.status === 'ACTIVE' && clueData.clue && (
              <Card className="border-[#253142] bg-[#111B2A]">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="default">
                      DOSSIER {String(clueData.clue.order).padStart(2, '0')} OF{' '}
                      {String(clueData.clue.totalClues).padStart(2, '0')}
                    </Badge>
                    <div className="flex items-center gap-2">
                      <Badge variant="muted">{clueData.clue.difficulty}</Badge>
                      <Badge variant="blue">{clueData.clue.points} PTS</Badge>
                    </div>
                  </div>
                  <CardTitle className="mt-3 text-xl text-[#E2E8F0]">
                    {clueData.clue.title}
                  </CardTitle>
                  <CardDescription className="whitespace-pre-wrap pt-2 text-sm leading-relaxed text-[#E2E8F0]">
                    {clueData.clue.questionText}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-6">
                  {clueData.clue.resources.length > 0 && (
                    <div className="space-y-2.5">
                      <h2 className="font-mono text-xs uppercase tracking-wider text-[#94A3B8]">
                        Evidence Artifacts
                      </h2>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {clueData.clue.resources.map((res) => (
                          <EvidenceResourceCard key={res.id} resource={res} />
                        ))}
                      </div>
                    </div>
                  )}

                  <form onSubmit={handleSubmit} className="space-y-4 border-t border-[#253142] pt-5">
                    {(clueData.clue.answerFields?.length ?? 0) > 0 ? (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-xs uppercase tracking-wider text-[#94A3B8]">
                            Required Investigation Findings ({clueData.clue.answerFields!.length})
                          </span>
                          <span className="font-mono text-[11px] text-[#94A3B8]">
                            All fields must be verified together
                          </span>
                        </div>
                        <div className="grid gap-3.5 sm:grid-cols-2">
                          {clueData.clue.answerFields!.map((field) => (
                            <div key={field.fieldKey} className="space-y-1.5">
                              <label
                                htmlFor={`field-${field.fieldKey}`}
                                className="flex items-center justify-between text-xs font-medium text-[#E2E8F0]"
                              >
                                <span>{field.label}</span>
                                {field.unit && (
                                  <span className="font-mono text-[11px] text-[#22D3EE]">
                                    {field.unit}
                                  </span>
                                )}
                              </label>
                              <input
                                id={`field-${field.fieldKey}`}
                                name={field.fieldKey}
                                type="text"
                                required={field.required}
                                maxLength={512}
                                disabled={submitMutation.isPending || timerExpiredLocally}
                                value={structuredAnswers[field.fieldKey] ?? ''}
                                onChange={(e) =>
                                  handleStructuredChange(field.fieldKey, e.target.value)
                                }
                                placeholder={field.roundingHint ?? 'Enter verified value...'}
                                className="w-full rounded-md border border-[#253142] bg-[#080C14] px-3 py-2 font-mono text-sm text-[#E2E8F0] placeholder:text-slate-600 focus:border-[#22D3EE] focus:outline-none disabled:opacity-50"
                              />
                              {field.roundingHint && (
                                <p className="font-mono text-[11px] text-[#94A3B8]">
                                  {field.roundingHint}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                        <div className="flex justify-end pt-1">
                          <Button
                            type="submit"
                            disabled={
                              submitMutation.isPending ||
                              timerExpiredLocally ||
                              clueData.clue.answerFields!.some(
                                (f) =>
                                  f.required &&
                                  !(structuredAnswers[f.fieldKey] ?? '').trim(),
                              )
                            }
                          >
                            <Send className="h-4 w-4" />
                            {submitMutation.isPending ? 'Verifying...' : 'Submit Investigation'}
                          </Button>
                        </div>
                      </>
                    ) : (
                      <>
                        <label
                          htmlFor="clue-answer-input"
                          className="block font-mono text-xs uppercase tracking-wider text-[#94A3B8]"
                        >
                          Submit Decoded Answer
                        </label>
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <input
                            id="clue-answer-input"
                            type="text"
                            required
                            maxLength={512}
                            disabled={submitMutation.isPending || timerExpiredLocally}
                            value={answer}
                            onChange={(e) => handleAnswerChange(e.target.value)}
                            placeholder="Enter decoded answer..."
                            className="flex-1 rounded-md border border-[#253142] bg-[#080C14] px-3.5 py-2.5 font-mono text-sm text-[#E2E8F0] placeholder:text-slate-600 focus:border-[#22D3EE] focus:outline-none disabled:opacity-50"
                          />
                          <Button
                            type="submit"
                            disabled={
                              submitMutation.isPending ||
                              timerExpiredLocally ||
                              answer.trim().length === 0
                            }
                          >
                            <Send className="h-4 w-4" />
                            {submitMutation.isPending ? 'Verifying...' : 'Submit Investigation'}
                          </Button>
                        </div>
                      </>
                    )}
                  </form>

                  {lastOutcome && (
                    <div
                      role="status"
                      className={
                        lastOutcome.result === 'INCORRECT'
                          ? 'flex items-center gap-2 rounded border border-[#EF4444]/40 bg-[#EF4444]/10 px-3.5 py-2.5 text-xs text-[#EF4444]'
                          : 'flex items-center gap-2 rounded border border-[#22C55E]/40 bg-[#22C55E]/10 px-3.5 py-2.5 text-xs text-[#22C55E]'
                      }
                    >
                      {lastOutcome.result === 'INCORRECT' ? (
                        <XCircle className="h-4 w-4 shrink-0" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      )}
                      <span>
                        {lastOutcome.result === 'INCORRECT' &&
                          'Investigation could not be verified. Review your evidence and try again.'}
                        {lastOutcome.result === 'CORRECT' &&
                          `Evidence verified. Challenge completed (+${lastOutcome.awardedPoints} pts). Next investigation unlocked.`}
                      </span>
                    </div>
                  )}

                  {submitMutation.isError && (
                    <div
                      role="alert"
                      className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3.5 py-2.5 text-xs text-[#F59E0B]"
                    >
                      {submitMutation.error instanceof ApiClientError
                        ? `${submitMutation.error.errorCode}: ${submitMutation.error.message}`
                        : 'Network interruption during submission. State reconciled; click Submit Investigation to retry safely.'}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Read-Only Investigation Notebook */}
            <Card className="border-[#253142] bg-[#111B2A]">
              <CardHeader className="py-3.5">
                <button
                  type="button"
                  onClick={() => setNotebookOpen((v) => !v)}
                  className="flex w-full items-center justify-between text-left"
                >
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-[#22D3EE]" />
                    <span className="font-mono text-xs uppercase tracking-wider text-[#E2E8F0]">
                      Investigation Notebook ({notebook?.entries.length ?? 0} Verified Cases)
                    </span>
                  </div>
                  {notebookOpen ? (
                    <ChevronUp className="h-4 w-4 text-[#94A3B8]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-[#94A3B8]" />
                  )}
                </button>
              </CardHeader>
              {notebookOpen && (
                <CardContent className="space-y-3 border-t border-[#253142] pt-4">
                  {!notebook || notebook.entries.length === 0 ? (
                    <p className="font-mono text-xs text-[#94A3B8]">
                      No verified findings recorded yet. Completed challenges appear here for reference.
                    </p>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {notebook.entries.map((entry) => (
                        <div
                          key={entry.clueId}
                          className="rounded-md border border-[#253142] bg-[#080C14] p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-[#22D3EE]">
                              CASE {String(entry.clueOrder).padStart(2, '0')} · {entry.clueTitle}
                            </span>
                            <Badge variant="success">+{entry.awardedPoints} PTS</Badge>
                          </div>
                          <dl className="mt-2 space-y-1 font-mono text-xs">
                            {entry.verifiedFindings.map((vf) => (
                              <div key={vf.fieldKey} className="flex justify-between gap-2">
                                <dt className="text-[#94A3B8]">{vf.label}:</dt>
                                <dd className="text-right font-semibold text-[#E2E8F0]">
                                  {vf.value}
                                  {vf.unit ? ` ${vf.unit}` : ''}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
