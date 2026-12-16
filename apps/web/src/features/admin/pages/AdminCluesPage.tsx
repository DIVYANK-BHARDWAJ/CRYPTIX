import { Link, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Database,
  ExternalLink,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingState } from '@/components/common/loading-state';
import {
  fetchVariantResourcePreviewUrl,
  useAdminClues,
  useAdminEvent,
  useAdminGenerationJobs,
  useAdminVariants,
  useClueAction,
  useGenerateVariants,
  useImportProductionBank,
  useReorderClues,
  useVerifyVariants,
} from '@/hooks/use-admin';
import { ApiClientError } from '@/lib/api-client';

export function AdminCluesPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { data: event } = useAdminEvent(eventId);
  const { data: clues, isLoading } = useAdminClues(eventId);
  const { data: variants } = useAdminVariants(eventId);
  const { data: jobs } = useAdminGenerationJobs(eventId);
  const clueAction = useClueAction(eventId ?? '');
  const reorderMutation = useReorderClues(eventId ?? '');
  const importBankMutation = useImportProductionBank(eventId ?? '');
  const generateVariantsMutation = useGenerateVariants(eventId ?? '');
  const verifyVariantsMutation = useVerifyVariants(eventId ?? '');

  const isLocked = event !== undefined && event.status !== 'DRAFT' && event.status !== 'READY';

  const moveClue = async (index: number, direction: -1 | 1) => {
    if (!clues) return;
    const target = index + direction;
    if (target < 0 || target >= clues.length) return;
    const nextOrder = [...clues];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(target, 0, moved);
    await reorderMutation.mutateAsync(nextOrder.map((c) => c.id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F4F1E8]">Challenges</h1>
          <p className="text-sm text-[#A5A5A5]">
            Manage sequential challenges, accepted answers, and publication status.
          </p>
        </div>

        {!isLocked && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              disabled={importBankMutation.isPending}
              onClick={() => void importBankMutation.mutateAsync()}
            >
              <Database className="h-4 w-4" />
              {importBankMutation.isPending ? 'Importing V4...' : 'Import V4 Question Bank'}
            </Button>
            <Button
              variant="secondary"
              disabled={generateVariantsMutation.isPending}
              onClick={() => void generateVariantsMutation.mutateAsync(false)}
            >
              <Sparkles className="h-4 w-4" />
              {generateVariantsMutation.isPending ? 'Generating...' : 'Generate Team Variants'}
            </Button>
            <Button
              variant="outline"
              disabled={verifyVariantsMutation.isPending}
              onClick={() => void verifyVariantsMutation.mutateAsync()}
            >
              <ShieldCheck className="h-4 w-4" />
              {verifyVariantsMutation.isPending ? 'Verifying...' : 'Verify Storage Checksums'}
            </Button>
            <Link to={`/admin/events/${eventId}/clues/new`}>
              <Button>
                <Plus className="h-4 w-4" />
                New Challenge
              </Button>
            </Link>
          </div>
        )}
      </div>

      {(clueAction.isError ||
        reorderMutation.isError ||
        importBankMutation.isError ||
        generateVariantsMutation.isError ||
        verifyVariantsMutation.isError) && (
        <div className="rounded border border-[#E05252]/40 bg-[#E05252]/10 px-4 py-2.5 text-xs text-[#E05252]">
          {((clueAction.error ??
            reorderMutation.error ??
            importBankMutation.error ??
            generateVariantsMutation.error ??
            verifyVariantsMutation.error) instanceof ApiClientError
            ? ((clueAction.error ??
                reorderMutation.error ??
                importBankMutation.error ??
                generateVariantsMutation.error ??
                verifyVariantsMutation.error) as ApiClientError).message
            : 'Operation failed')}
        </div>
      )}

      {verifyVariantsMutation.isSuccess && (
        <div className="flex items-center gap-2 rounded border border-[#39C98A]/40 bg-[#39C98A]/10 px-4 py-2.5 text-xs text-[#39C98A]">
          <CheckCircle2 className="h-4 w-4" />
          Verified {verifyVariantsMutation.data.verifiedCount} of {verifyVariantsMutation.data.total} private MinIO resources (Failed: {verifyVariantsMutation.data.failedCount}).
        </div>
      )}

      <Card className="border-[#30343B] bg-[#111111]">
        <CardHeader>
          <CardTitle className="text-base">
            Challenge Sequence ({clues?.length ?? 0} / {event?.expectedClueCount ?? 10})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <LoadingState label="Loading challenges..." />
          ) : !clues?.length ? (
            <p className="py-8 text-center text-sm text-[#A5A5A5]">
              No challenges created yet.
            </p>
          ) : (
            <div className="space-y-2">
              {clues.map((clue, idx) => (
                <div
                  key={clue.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded border border-[#30343B] bg-[#080808] px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#E5B94E]">
                        #{clue.order}
                      </span>
                      <span className="font-medium text-[#F4F1E8]">{clue.title}</span>
                      <Badge variant={clue.status === 'PUBLISHED' ? 'success' : 'muted'}>
                        {clue.status}
                      </Badge>
                      <Badge variant="muted">{clue.difficulty}</Badge>
                      <Badge variant="blue">{clue.points} pts</Badge>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-[#A5A5A5]">
                      Answers: {clue.answerFields && clue.answerFields.length > 0
                        ? `${clue.answerFields.length} structured field(s)`
                        : clue.answerConfigured
                          ? `${clue.answerVariantCount} variant(s) (${clue.answerNormalizationMode})`
                          : 'NOT CONFIGURED'}
                      {' · '}
                      Evidence: {clue.resources.length} template(s)
                    </div>
                    {clue.answerFields && clue.answerFields.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {clue.answerFields.map((f) => (
                          <span
                            key={f.fieldKey}
                            className="rounded border border-[#30343B] bg-[#111111] px-2 py-0.5 font-mono text-[10px] text-[#A5A5A5]"
                          >
                            {f.label} ({f.validationType})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isLocked && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={idx === 0 || reorderMutation.isPending}
                          onClick={() => void moveClue(idx, -1)}
                          aria-label={`Move challenge ${clue.order} up`}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={idx === clues.length - 1 || reorderMutation.isPending}
                          onClick={() => void moveClue(idx, 1)}
                          aria-label={`Move challenge ${clue.order} down`}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        {clue.status === 'DRAFT' ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={clueAction.isPending}
                            onClick={() =>
                              void clueAction.mutateAsync({ clueId: clue.id, action: 'publish' })
                            }
                          >
                            Publish
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={clueAction.isPending}
                            onClick={() =>
                              void clueAction.mutateAsync({ clueId: clue.id, action: 'unpublish' })
                            }
                          >
                            Unpublish
                          </Button>
                        )}
                      </>
                    )}

                    <Link to={`/admin/events/${eventId}/clues/${clue.id}`}>
                      <Button size="sm" variant="outline">
                        {isLocked ? 'View' : 'Edit'}
                      </Button>
                    </Link>

                    {!isLocked && (
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={clueAction.isPending}
                        onClick={() =>
                          void clueAction.mutateAsync({ clueId: clue.id, action: 'delete' })
                        }
                        aria-label={`Delete challenge ${clue.order}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Team-Specific Variant & Evidence Status */}
      <Card className="border-[#30343B] bg-[#111111]">
        <CardHeader>
          <CardTitle className="text-base">
            Team-Specific Variants & Private Evidence ({variants?.length ?? 0})
          </CardTitle>
          <CardDescription className="text-[#A5A5A5]">
            {jobs && jobs[0]
              ? `Latest job: ${jobs[0].status} · ${jobs[0].completedVariants} completed, ${jobs[0].failedVariants} failed (v${jobs[0].contentVersion})`
              : 'No variant generation jobs executed yet.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!variants?.length ? (
            <p className="py-4 text-xs text-[#A5A5A5]">
              Register teams and click Generate Team Variants to build deterministic per-team evidence packages.
            </p>
          ) : (
            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {variants.slice(0, 30).map((v) => (
                <div
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#30343B] bg-[#080808] px-3 py-2 text-xs"
                >
                  <div className="font-mono">
                    <span className="font-bold text-[#E5B94E]">{v.teamCode}</span> · Case{' '}
                    {String(v.clueOrder).padStart(2, '0')} · {v.answerFieldCount} fields
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={v.verified ? 'success' : 'warning'}>
                      {v.verified ? 'VERIFIED' : 'PENDING'}
                    </Badge>
                    {v.resources.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={async () => {
                          if (!eventId) return;
                          const prev = await fetchVariantResourcePreviewUrl(eventId, r.id);
                          window.open(prev.downloadUrl, '_blank', 'noopener,noreferrer');
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[#30343B] bg-[#111111] px-2 py-0.5 font-mono text-[10px] text-[#F4F1E8] hover:border-[#E5B94E]"
                        title={`SHA-256: ${r.sha256Checksum}`}
                      >
                        {r.originalFileName}
                        <ExternalLink className="h-2.5 w-2.5 text-[#E5B94E]" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
