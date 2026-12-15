import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Eye, FlaskConical, Lock, Save } from 'lucide-react';
import type { AnswerNormalizationMode, ClueDifficulty } from '@cryptix/shared';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingState } from '@/components/common/loading-state';
import {
  useAdminClue,
  useAdminClues,
  useAdminEvent,
  useCreateClue,
  useTestClueAnswer,
  useUpdateClue,
} from '@/hooks/use-admin';
import { ApiClientError } from '@/lib/api-client';
import { formatIstTimestamp } from '../format-ist';

export function AdminClueEditorPage({ mode }: { mode: 'create' | 'edit' }) {
  const { eventId, clueId } = useParams<{ eventId: string; clueId?: string }>();
  const navigate = useNavigate();

  const { data: event } = useAdminEvent(eventId);
  const { data: existingClues } = useAdminClues(eventId);
  const { data: clue, isLoading } = useAdminClue(mode === 'edit' ? clueId : undefined);

  const createMutation = useCreateClue(eventId ?? '');
  const updateMutation = useUpdateClue(eventId ?? '', clueId ?? '');
  const testAnswerMutation = useTestClueAnswer(clueId ?? '');

  const [order, setOrder] = useState(1);
  const [title, setTitle] = useState('');
  const [questionText, setQuestionText] = useState('');
  const [organizerNotes, setOrganizerNotes] = useState('');
  const [difficulty, setDifficulty] = useState<ClueDifficulty>('MEDIUM' as ClueDifficulty);
  const [points, setPoints] = useState(100);
  const [normMode, setNormMode] = useState<AnswerNormalizationMode>(
    'TRIM_CASE_INSENSITIVE' as AnswerNormalizationMode,
  );
  const [answersText, setAnswersText] = useState('');
  const [replaceAnswers, setReplaceAnswers] = useState(mode === 'create');
  const [showPreview, setShowPreview] = useState(false);
  const [candidateAnswer, setCandidateAnswer] = useState('');

  useEffect(() => {
    if (mode === 'create' && existingClues) {
      setOrder(existingClues.length + 1);
    }
  }, [mode, existingClues]);

  useEffect(() => {
    if (clue) {
      setOrder(clue.order);
      setTitle(clue.title);
      setQuestionText(clue.questionText);
      setOrganizerNotes(clue.organizerNotes ?? '');
      setDifficulty(clue.difficulty);
      setPoints(clue.points);
      setNormMode(clue.answerNormalizationMode);
    }
  }, [clue]);

  if (mode === 'edit' && isLoading) {
    return <LoadingState label="Loading challenge editor..." />;
  }

  const isLocked = event !== undefined && event.status !== 'DRAFT' && event.status !== 'READY';
  const activeError = createMutation.error ?? updateMutation.error;

  const parseAnswersList = () =>
    answersText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const acceptedAnswers = replaceAnswers ? parseAnswersList() : undefined;

    if (mode === 'create') {
      const created = await createMutation.mutateAsync({
        order,
        title,
        questionText,
        organizerNotes: organizerNotes || undefined,
        difficulty,
        points,
        answerNormalizationMode: normMode,
        acceptedAnswers: acceptedAnswers?.length ? acceptedAnswers : undefined,
      });
      navigate(`/admin/events/${eventId}/clues/${created.id}`);
    } else {
      await updateMutation.mutateAsync({
        title,
        questionText,
        organizerNotes: organizerNotes || undefined,
        difficulty,
        points,
        ...(replaceAnswers
          ? { answerNormalizationMode: normMode, acceptedAnswers }
          : {}),
      });
      setReplaceAnswers(false);
      setAnswersText('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#E2E8F0]">
            {mode === 'create' ? 'New Challenge' : `Challenge #${order}: ${title}`}
          </h1>
          <p className="text-sm text-[#94A3B8]">
            {isLocked
              ? 'Read-only: competitive configuration is locked after event start.'
              : 'Configure participant question, accepted answer digests, and organizer notes.'}
          </p>
        </div>

        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setShowPreview((v) => !v)}>
            <Eye className="h-4 w-4" />
            {showPreview ? 'Hide Participant Preview' : 'Participant Preview'}
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate(`/admin/events/${eventId}/clues`)}
          >
            Back to Challenges
          </Button>
        </div>
      </div>

      {showPreview && (
        <Card className="border-[#22D3EE]/40 bg-[#080C14]">
          <CardHeader>
            <Badge variant="default" className="w-fit">
              PARTICIPANT VIEW PREVIEW (NO ANSWERS SHOWN)
            </Badge>
            <CardTitle className="mt-2">{title || 'Untitled Challenge'}</CardTitle>
            <CardDescription className="whitespace-pre-wrap pt-2 text-[#E2E8F0]">
              {questionText || 'Question text preview...'}
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <form onSubmit={handleSubmit} className="space-y-6 lg:col-span-2">
          <Card className="border-[#253142] bg-[#111B2A]">
            <CardHeader>
              <CardTitle className="text-base">Participant-Visible Content</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-mono text-xs uppercase text-[#94A3B8]">
                    Order
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    disabled={mode === 'edit' || isLocked}
                    value={order}
                    onChange={(e) => setOrder(Number(e.target.value))}
                    className="w-full rounded border border-[#253142] bg-[#080C14] px-3 py-2 font-mono text-sm text-[#E2E8F0] disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-mono text-xs uppercase text-[#94A3B8]">
                    Difficulty
                  </label>
                  <select
                    disabled={isLocked}
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as ClueDifficulty)}
                    className="w-full rounded border border-[#253142] bg-[#080C14] px-3 py-2 font-mono text-sm text-[#E2E8F0] disabled:opacity-50"
                  >
                    <option value="EASY">EASY</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HARD">HARD</option>
                    <option value="EXPERT">EXPERT</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-mono text-xs uppercase text-[#94A3B8]">
                    Points
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    disabled={isLocked}
                    value={points}
                    onChange={(e) => setPoints(Number(e.target.value))}
                    className="w-full rounded border border-[#253142] bg-[#080C14] px-3 py-2 font-mono text-sm text-[#E2E8F0] disabled:opacity-50"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-mono text-xs uppercase text-[#94A3B8]">
                  Title
                </label>
                <input
                  type="text"
                  required
                  disabled={isLocked}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded border border-[#253142] bg-[#080C14] px-3 py-2 text-sm text-[#E2E8F0] disabled:opacity-50"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-xs uppercase text-[#94A3B8]">
                  Question / Investigation Objective
                </label>
                <textarea
                  rows={5}
                  required
                  disabled={isLocked}
                  value={questionText}
                  onChange={(e) => setQuestionText(e.target.value)}
                  className="w-full rounded border border-[#253142] bg-[#080C14] px-3 py-2 text-sm text-[#E2E8F0] disabled:opacity-50"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-xs uppercase text-[#94A3B8]">
                  Private Organizer Notes (Never shown to participants)
                </label>
                <textarea
                  rows={2}
                  disabled={isLocked}
                  value={organizerNotes}
                  onChange={(e) => setOrganizerNotes(e.target.value)}
                  className="w-full rounded border border-[#253142] bg-[#080C14] px-3 py-2 text-sm text-[#E2E8F0] disabled:opacity-50"
                />
              </div>
            </CardContent>
          </Card>

          <Card className="border-[#253142] bg-[#111B2A]">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Lock className="h-4 w-4 text-[#22D3EE]" />
                  Accepted Answers (HMAC-SHA256)
                </CardTitle>
                {clue && (
                  <Badge variant={clue.answerConfigured ? 'success' : 'warning'}>
                    {clue.answerConfigured
                      ? `${clue.answerVariantCount} variant(s) configured`
                      : 'No answers configured'}
                  </Badge>
                )}
              </div>
              <CardDescription>
                Plaintext answers are never stored or returned. Last updated:{' '}
                {formatIstTimestamp(clue?.answersUpdatedAt)}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {mode === 'edit' && !isLocked && (
                <label className="flex items-center gap-2 text-xs text-[#E2E8F0]">
                  <input
                    type="checkbox"
                    checked={replaceAnswers}
                    onChange={(e) => setReplaceAnswers(e.target.checked)}
                  />
                  Replace existing accepted-answer set
                </label>
              )}

              {replaceAnswers && !isLocked && (
                <>
                  <div>
                    <label className="mb-1 block font-mono text-xs uppercase text-[#94A3B8]">
                      Normalization Policy
                    </label>
                    <select
                      value={normMode}
                      onChange={(e) => setNormMode(e.target.value as AnswerNormalizationMode)}
                      className="w-full rounded border border-[#253142] bg-[#080C14] px-3 py-2 font-mono text-sm text-[#E2E8F0]"
                    >
                      <option value="TRIM_CASE_INSENSITIVE">TRIM_CASE_INSENSITIVE</option>
                      <option value="CASE_INSENSITIVE">CASE_INSENSITIVE</option>
                      <option value="EXACT">EXACT</option>
                      <option value="ALPHANUMERIC_UPPER">ALPHANUMERIC_UPPER</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block font-mono text-xs uppercase text-[#94A3B8]">
                      Accepted Answers (one per line)
                    </label>
                    <textarea
                      rows={3}
                      required={mode === 'edit' && replaceAnswers}
                      value={answersText}
                      onChange={(e) => setAnswersText(e.target.value)}
                      placeholder={'primary-answer\nalternative-variant'}
                      className="w-full rounded border border-[#253142] bg-[#080C14] px-3 py-2 font-mono text-sm text-[#E2E8F0]"
                    />
                  </div>
                </>
              )}

              {activeError && (
                <div className="rounded border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#EF4444]">
                  {activeError instanceof ApiClientError
                    ? activeError.message
                    : 'Failed to save challenge'}
                </div>
              )}

              {!isLocked && (
                <Button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                >
                  <Save className="h-4 w-4" />
                  {mode === 'create' ? 'Create Challenge' : 'Save Challenge'}
                </Button>
              )}
            </CardContent>
          </Card>
        </form>

        <div className="space-y-6">
          {mode === 'edit' && (
            <Card className="border-[#253142] bg-[#111B2A]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <FlaskConical className="h-4 w-4 text-[#3B82F6]" />
                  Answer Validation Tester
                </CardTitle>
                <CardDescription>
                  Tests candidate answers using live gameplay normalization and HMAC digests.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <input
                  type="text"
                  disabled={isLocked}
                  value={candidateAnswer}
                  onChange={(e) => setCandidateAnswer(e.target.value)}
                  placeholder="Enter candidate answer..."
                  className="w-full rounded border border-[#253142] bg-[#080C14] px-3 py-2 font-mono text-sm text-[#E2E8F0] disabled:opacity-50"
                />
                <Button
                  variant="secondary"
                  className="w-full"
                  disabled={isLocked || !candidateAnswer.trim() || testAnswerMutation.isPending}
                  onClick={() => void testAnswerMutation.mutateAsync(candidateAnswer)}
                >
                  Test Answer
                </Button>
                {testAnswerMutation.data && (
                  <div
                    className={
                      testAnswerMutation.data.accepted
                        ? 'rounded border border-[#22C55E]/40 bg-[#22C55E]/10 px-3 py-2 font-mono text-xs text-[#22C55E]'
                        : 'rounded border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 font-mono text-xs text-[#EF4444]'
                    }
                  >
                    {testAnswerMutation.data.accepted ? 'ACCEPTED' : 'REJECTED'} (
                    {testAnswerMutation.data.normalizationMode})
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <Card className="border-[#253142] bg-[#111B2A]">
            <CardHeader>
              <CardTitle className="text-base">Evidence Resources</CardTitle>
              <CardDescription>
                Evidence file upload &amp; signed delivery are scheduled for Phase 06.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {!clue?.resources.length ? (
                <p className="text-[#94A3B8]">No evidence files attached yet.</p>
              ) : (
                clue.resources.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded border border-[#253142] bg-[#080C14] px-3 py-2"
                  >
                    <span className="text-[#E2E8F0]">{r.displayName}</span>
                    <span className="font-mono text-[#94A3B8]">
                      {Math.ceil(r.fileSizeBytes / 1024)} KB
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
