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
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/common/loading-state';
import { CryptixLogo } from '@/components/common/cryptix-logo';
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
  useGameplayState,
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

  useGameplayState(Boolean(team));
  const {
    data: clueData,
    isLoading: clueLoading,
    isError: clueError,
    refetch: refetchClue,
    dataUpdatedAt,
  } = useCurrentClue(Boolean(team), false);
  const { data: progress, refetch: refetchProgress } = useTeamProgress(Boolean(team), false);
  const { data: eventStatus, refetch: refetchEvent } = useEventStatus(false, false);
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
      setLastOutcome((prev) => (prev?.result === 'CORRECT' ? prev : null));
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
      {/* Persistent Competition Command Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#40351F] bg-[#080808] p-4 shadow-lg shadow-black/50">
        <div className="flex items-center gap-3.5">
          <CryptixLogo variant="icon" size="sm" className="hidden sm:inline-flex" />
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-lg font-bold tracking-tight text-[#F4F1E8]">
                {clueData?.team.teamName ?? team.teamName}
              </h1>
              <Badge variant="default">{team.teamCode}</Badge>
              <span className="hidden font-mono text-xs text-[#858585] md:inline">
                {eventStatus?.eventName ?? 'Investigation'}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-xs text-[#A5A5A5]">
              <span>
                SCORE: <strong className="text-[#E5B94E]">{currentScore}</strong> / {maxScore}
              </span>
              <span className="text-[#30343B]">·</span>
              <span>
                CASE{' '}
                <strong className="text-[#F4F1E8]">
                  {String(Math.min(currentOrder, totalChallenges)).padStart(2, '0')}
                </strong>{' '}
                / {String(totalChallenges).padStart(2, '0')}
              </span>
              <span className="text-[#30343B]">·</span>
              <span>
                SOLVED: <strong className="text-[#39C98A]">{solvedCount}</strong>
              </span>
              {progress?.participantRankVisible && progress.currentRank !== null && (
                <>
                  <span className="text-[#30343B]">·</span>
                  <span>
                    RANK: <strong className="text-[#E5B94E]">#{progress.currentRank}</strong>
                  </span>
                </>
              )}
            </div>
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
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#F0A93B]/45 bg-[#F0A93B]/10 px-4 py-2.5 text-xs text-[#F0A93B]"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Connection interrupted. Last sync:{' '}
            {dataUpdatedAt ? new Date(dataUpdatedAt).toLocaleTimeString() : '—'}. Points cannot be
            awarded offline.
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
        <Card className="border-[#E05252]/40 bg-[#111111]">
          <CardHeader>
            <Badge variant="danger" className="w-fit">ACCESS RESTRICTED</Badge>
            <CardTitle className="mt-2 flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-[#E05252]" />
              Competition Access Restricted
            </CardTitle>
            <CardDescription>
              Your team&apos;s competition access has been restricted by the organizers. Please
              contact the event administration team.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : clueData?.status === 'WAITING_FOR_QUESTION' || clueData?.status === 'SOLVED_WAITING' ? (
        <Card className="obsidian-classified-card border-[#40351F]">
          <CardHeader>
            <Badge variant="default" className="w-fit border-[#E5B94E]/40 text-[#E5B94E]">
              {clueData.status === 'SOLVED_WAITING'
                ? 'VERIFIED SOLUTION RECORDED'
                : 'AWAITING QUESTION RELEASE'}
            </Badge>
            <CardTitle className="mt-2 text-xl text-[#F4F1E8]">
              {clueData.status === 'SOLVED_WAITING'
                ? 'Challenge Solved — Stand By for Next Release'
                : 'Awaiting Administrator Question Release'}
            </CardTitle>
            <CardDescription>
              {clueData.status === 'SOLVED_WAITING'
                ? 'Your team has solved the currently active challenge. Please stand by until the organizers close this question and release the next challenge.'
                : 'No investigation challenge is currently open. When the organizers release the next question, this workspace will update automatically.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 font-mono text-xs sm:grid-cols-2">
            <div className="rounded-md border border-[#40351F] bg-[#080808] p-3.5">
              <div className="text-[#8C692D]">TEAM SCORE</div>
              <div className="mt-1 text-lg font-bold text-[#E5B94E]">
                {currentScore} / {maxScore}
              </div>
            </div>
            <div className="rounded-md border border-[#30343B] bg-[#080808] p-3.5">
              <div className="text-[#858585]">SOLVED CHALLENGES</div>
              <div className="mt-1 text-lg font-bold text-[#F4F1E8]">
                {solvedCount} / {totalChallenges}
              </div>
            </div>
          </CardContent>
        </Card>
      ) : clueData?.status === 'EXPIRED' ? (
        <Card className="obsidian-classified-card border-[#F0A93B]/40">
          <CardHeader>
            <Badge variant="warning" className="w-fit">COMPETITION CONCLUDED</Badge>
            <CardTitle className="mt-2 text-xl">Competition Time Expired</CardTitle>
            <CardDescription>
              The global competition clock has concluded. Qualification depends on official rankings.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 font-mono text-xs sm:grid-cols-3">
              <div className="rounded-md border border-[#40351F] bg-[#080808] p-3.5">
                <div className="text-[#8C692D]">FINAL RECORDED SCORE</div>
                <div className="mt-1 text-lg font-bold text-[#E5B94E]">
                  {currentScore} / {maxScore}
                </div>
              </div>
              <div className="rounded-md border border-[#30343B] bg-[#080808] p-3.5">
                <div className="text-[#858585]">SOLVED CHALLENGES</div>
                <div className="mt-1 text-lg font-bold text-[#F4F1E8]">
                  {solvedCount} / {totalChallenges}
                </div>
              </div>
              <div className="rounded-md border border-[#30343B] bg-[#080808] p-3.5">
                <div className="text-[#858585]">OFFICIAL RESULTS</div>
                <div className="mt-1 text-sm font-semibold text-[#F4F1E8]">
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
          <aside className="min-w-0 space-y-4 lg:col-span-1">
            <Card className="border-[#30343B] bg-[#111111]">
              <CardHeader className="pb-3">
                <CardTitle className="font-mono text-xs uppercase tracking-[0.16em] text-[#A5A5A5]">
                  Investigation Sequence
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-1.5 sm:grid-cols-5 lg:grid-cols-1">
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
                        'flex items-center justify-between rounded border px-3 py-2 font-mono text-xs transition-colors',
                        state === 'CURRENT'
                          ? 'border-[#E5B94E] bg-[#1B1B1B] text-[#E5B94E]'
                          : state === 'COMPLETED'
                            ? 'border-[#39C98A]/35 bg-[#39C98A]/8 text-[#39C98A]'
                            : 'border-[#30343B] bg-[#080808] text-[#858585]',
                      )}
                    >
                      <span className="font-semibold">{String(num).padStart(2, '0')}</span>
                      <span className="flex items-center gap-1.5 text-[11px]">
                        {state === 'COMPLETED' && (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span className="hidden lg:inline">Verified</span>
                          </>
                        )}
                        {state === 'CURRENT' && (
                          <span className="font-semibold text-[#F5D78E]">Active</span>
                        )}
                        {state === 'LOCKED' && (
                          <>
                            <Lock className="h-3 w-3" />
                            <span className="hidden lg:inline">Locked</span>
                          </>
                        )}
                      </span>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <Card className="border-[#30343B] bg-[#111111]">
              <CardHeader className="pb-2">
                <CardTitle className="font-mono text-xs uppercase tracking-[0.16em] text-[#A5A5A5]">
                  Team Telemetry
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 font-mono text-xs text-[#A5A5A5]">
                <div className="flex justify-between">
                  <span>Verified Solves</span>
                  <span className="font-semibold text-[#39C98A]">
                    {progress?.correctAttempts ?? solvedCount}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Rejected Attempts</span>
                  <span className="text-[#F4F1E8]">{progress?.incorrectAttempts ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span>Active Elapsed</span>
                  <span className="text-[#E5B94E]">
                    {formatCompetitionDuration(progress?.activeElapsedMilliseconds ?? 0)}
                  </span>
                </div>
              </CardContent>
            </Card>
          </aside>

          {/* Main Investigation Area */}
          <div className="min-w-0 space-y-6 lg:col-span-3">
            {clueData?.status === 'PAUSED' && (
              <Card className="border-[#F0A93B]/45 bg-[#111111]">
                <CardHeader>
                  <Badge variant="warning" className="w-fit">OPERATION SUSPENDED</Badge>
                  <CardTitle className="mt-2 flex items-center gap-2 text-lg text-[#F0A93B]">
                    <PauseCircle className="h-5 w-5" />
                    Investigation Temporarily Paused
                  </CardTitle>
                  <CardDescription className="text-[#F4F1E8]">
                    Investigation temporarily paused by the organizers. Your verified progress and
                    remaining competition time are preserved. Gameplay resumes automatically when
                    authorized.
                  </CardDescription>
                </CardHeader>
              </Card>
            )}

            {clueData?.status === 'ACTIVE' && clueData.clue && (
              <Card className="obsidian-classified-card">
                <CardHeader className="border-b border-[#30343B]/70 pb-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="default">
                        DOSSIER {String(clueData.clue.order).padStart(2, '0')} OF{' '}
                        {String(clueData.clue.totalClues).padStart(2, '0')}
                      </Badge>
                      <span className="hidden font-mono text-[11px] uppercase tracking-[0.18em] text-[#8C692D] sm:inline">
                        CONFIDENTIAL CASE FILE
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="muted">{clueData.clue.difficulty}</Badge>
                      <Badge variant="default">{clueData.clue.points} PTS</Badge>
                    </div>
                  </div>
                  <CardTitle className="mt-3 text-2xl text-[#F4F1E8]">
                    {clueData.clue.title}
                  </CardTitle>
                  <CardDescription className="whitespace-pre-wrap pt-2 text-[15px] leading-relaxed text-[#F4F1E8]/90">
                    {clueData.clue.questionText}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-6 pt-6">
                  {clueData.clue.resources.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="font-mono text-xs uppercase tracking-[0.18em] text-[#E5B94E]">
                          Evidence Archive / {String(clueData.clue.resources.length).padStart(2, '0')} Files
                        </h2>
                        <span className="font-mono text-[11px] text-[#858585]">
                          Authorized Team Artifacts
                        </span>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {clueData.clue.resources.map((res) => (
                          <EvidenceResourceCard key={res.id} resource={res} />
                        ))}
                      </div>
                    </div>
                  )}

                  <form
                    onSubmit={handleSubmit}
                    className="space-y-4 rounded-lg border border-[#40351F]/80 bg-[#080808] p-5"
                  >
                    {(clueData.clue.answerFields?.length ?? 0) > 0 ? (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#30343B]/60 pb-3">
                          <span className="font-mono text-xs uppercase tracking-[0.18em] text-[#E5B94E]">
                            Submit Your Findings ({clueData.clue.answerFields!.length} Fields)
                          </span>
                          <span className="font-mono text-[11px] text-[#858585]">
                            All required fields must be verified together
                          </span>
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2">
                          {clueData.clue.answerFields!.map((field) => (
                            <div key={field.fieldKey} className="space-y-1.5">
                              <label
                                htmlFor={`field-${field.fieldKey}`}
                                className="flex items-center justify-between text-xs font-medium text-[#F4F1E8]"
                              >
                                <span>
                                  {field.label}
                                  {field.required && <span className="ml-1 text-[#E5B94E]">*</span>}
                                </span>
                                {field.unit && (
                                  <span className="font-mono text-[11px] text-[#E5B94E]">
                                    {field.unit}
                                  </span>
                                )}
                              </label>
                              <Input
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
                                className="font-mono"
                              />
                              {field.roundingHint && (
                                <p className="font-mono text-[11px] text-[#858585]">
                                  {field.roundingHint}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                        <div className="flex justify-end pt-2">
                          <Button
                            type="submit"
                            size="lg"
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
                          className="block font-mono text-xs uppercase tracking-[0.18em] text-[#E5B94E]"
                        >
                          Submit Your Findings
                        </label>
                        <div className="flex flex-col gap-2.5 sm:flex-row">
                          <Input
                            id="clue-answer-input"
                            type="text"
                            required
                            maxLength={512}
                            disabled={submitMutation.isPending || timerExpiredLocally}
                            value={answer}
                            onChange={(e) => handleAnswerChange(e.target.value)}
                            placeholder="Enter verified finding..."
                            className="flex-1 font-mono"
                          />
                          <Button
                            type="submit"
                            size="lg"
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
                          ? 'flex items-center gap-2.5 rounded-md border border-[#E05252]/45 bg-[#E05252]/10 px-4 py-3 text-xs text-[#E05252]'
                          : 'flex items-center gap-2.5 rounded-md border border-[#39C98A]/45 bg-[#39C98A]/10 px-4 py-3 text-xs text-[#39C98A]'
                      }
                    >
                      {lastOutcome.result === 'INCORRECT' ? (
                        <XCircle className="h-4 w-4 shrink-0" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      )}
                      <span>
                        {lastOutcome.result === 'INCORRECT' &&
                          'Findings could not be verified. Review the evidence archive and try again.'}
                        {lastOutcome.result === 'CORRECT' &&
                          `Findings verified. Case completed (+${lastOutcome.awardedPoints} pts). Next dossier unlocked.`}
                      </span>
                    </div>
                  )}

                  {submitMutation.isError && (
                    <div
                      role="alert"
                      className="rounded-md border border-[#F0A93B]/45 bg-[#F0A93B]/10 px-4 py-3 text-xs text-[#F0A93B]"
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
            <Card className="border-[#30343B] bg-[#111111]">
              <CardHeader className="py-3.5">
                <button
                  type="button"
                  onClick={() => setNotebookOpen((v) => !v)}
                  aria-expanded={notebookOpen}
                  className="flex w-full items-center justify-between text-left"
                >
                  <div className="flex items-center gap-2.5">
                    <BookOpen className="h-4 w-4 text-[#E5B94E]" />
                    <span className="font-mono text-xs uppercase tracking-[0.16em] text-[#F4F1E8]">
                      Investigation Notebook ({notebook?.entries.length ?? 0} Verified Cases)
                    </span>
                  </div>
                  {notebookOpen ? (
                    <ChevronUp className="h-4 w-4 text-[#A5A5A5]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-[#A5A5A5]" />
                  )}
                </button>
              </CardHeader>
              {notebookOpen && (
                <CardContent className="space-y-3 border-t border-[#30343B]/70 pt-4">
                  {!notebook || notebook.entries.length === 0 ? (
                    <p className="font-mono text-xs text-[#858585]">
                      No verified intelligence recorded yet. Completed dossiers appear here for
                      cross-case reference.
                    </p>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {notebook.entries.map((entry) => (
                        <div
                          key={entry.clueId}
                          className="rounded-md border border-[#40351F] bg-[#080808] p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-[#E5B94E]">
                              CASE {String(entry.clueOrder).padStart(2, '0')} · {entry.clueTitle}
                            </span>
                            <Badge variant="success">+{entry.awardedPoints} PTS</Badge>
                          </div>
                          <dl className="mt-2.5 space-y-1 font-mono text-xs">
                            {entry.verifiedFindings.map((vf) => (
                              <div key={vf.fieldKey} className="flex justify-between gap-2">
                                <dt className="text-[#A5A5A5]">{vf.label}:</dt>
                                <dd className="text-right font-semibold text-[#F4F1E8]">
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
