import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Plus, Settings } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingState } from '@/components/common/loading-state';
import {
  useAdminEvent,
  useAdminEvents,
  useCreateEvent,
  useUpdateEvent,
} from '@/hooks/use-admin';
import { ApiClientError } from '@/lib/api-client';
import { formatIstTimestamp } from '../format-ist';

export function AdminEventsListPage() {
  const { data: events, isLoading } = useAdminEvents();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#F4F1E8]">Competitions</h1>
          <p className="text-sm text-[#A5A5A5]">
            Create, configure, and inspect historical or upcoming competitions.
          </p>
        </div>
        <Link to="/admin/events/new">
          <Button>
            <Plus className="h-4 w-4" />
            New Competition
          </Button>
        </Link>
      </div>

      {isLoading ? (
        <LoadingState label="Loading competitions..." />
      ) : !events?.length ? (
        <Card className="border-[#30343B] bg-[#111111]">
          <CardContent className="py-8 text-center text-sm text-[#A5A5A5]">
            No competitions created yet.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {events.map((ev) => (
            <Card key={ev.id} className="border-[#30343B] bg-[#111111]">
              <CardHeader className="flex flex-row items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <CardTitle className="text-lg">{ev.name}</CardTitle>
                    <Badge
                      variant={
                        ev.status === 'LIVE'
                          ? 'success'
                          : ev.status === 'PAUSED'
                            ? 'warning'
                            : ev.status === 'READY'
                              ? 'blue'
                              : 'muted'
                      }
                    >
                      {ev.status}
                    </Badge>
                  </div>
                  <CardDescription className="mt-1">
                    {ev.description || 'No description provided'}
                  </CardDescription>
                  <div className="mt-2 flex flex-wrap gap-4 font-mono text-xs text-[#A5A5A5]">
                    <span>Duration: {Math.round(ev.durationSeconds / 60)}m</span>
                    <span>Clues: {ev.clueCount ?? 0} / {ev.expectedClueCount}</span>
                    <span>Teams: {ev.teamCount ?? 0}</span>
                    <span>Qualifiers: {ev.qualificationCount}</span>
                    <span>Created: {formatIstTimestamp(ev.createdAt)}</span>
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Link to={`/admin/events/${ev.id}/control`}>
                    <Button size="sm">Control</Button>
                  </Link>
                  <Link to={`/admin/events/${ev.id}/settings`}>
                    <Button size="sm" variant="outline">
                      <Settings className="h-3.5 w-3.5" />
                      Settings
                    </Button>
                  </Link>
                </div>
              </CardHeader>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminEventFormPage({ mode }: { mode: 'create' | 'edit' }) {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const { data: existing, isLoading } = useAdminEvent(mode === 'edit' ? eventId : undefined);
  const createMutation = useCreateEvent();
  const updateMutation = useUpdateEvent(eventId ?? '');

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [expectedClueCount, setExpectedClueCount] = useState(10);
  const [qualificationCount, setQualificationCount] = useState(10);

  useEffect(() => {
    if (existing) {
      setName(existing.name);
      setDescription(existing.description ?? '');
      setInstructions(existing.participantInstructions ?? '');
      setDurationMinutes(Math.round(existing.durationSeconds / 60));
      setExpectedClueCount(existing.expectedClueCount);
      setQualificationCount(existing.qualificationCount);
    }
  }, [existing]);

  if (mode === 'edit' && isLoading) {
    return <LoadingState label="Loading competition settings..." />;
  }

  const isLocked =
    mode === 'edit' &&
    existing !== undefined &&
    existing.status !== 'DRAFT' &&
    existing.status !== 'READY';

  const activeError = createMutation.error ?? updateMutation.error;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name,
      description: description || undefined,
      participantInstructions: instructions || undefined,
      durationSeconds: durationMinutes * 60,
      expectedClueCount,
      qualificationCount,
    };

    if (mode === 'create') {
      const created = await createMutation.mutateAsync(payload);
      navigate(`/admin/events/${created.id}/control`);
    } else if (eventId) {
      await updateMutation.mutateAsync(payload);
      navigate(`/admin/events/${eventId}/control`);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#F4F1E8]">
          {mode === 'create' ? 'Create Competition' : 'Competition Settings'}
        </h1>
        <p className="text-sm text-[#A5A5A5]">
          {isLocked
            ? `Configuration is locked because this competition is ${existing?.status}.`
            : 'Configure competition duration, challenge count, and qualification quota.'}
        </p>
      </div>

      <Card className="border-[#30343B] bg-[#111111]">
        <CardContent className="pt-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block font-mono text-xs uppercase text-[#A5A5A5]">
                Competition Name
              </label>
              <input
                type="text"
                required
                disabled={isLocked}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="CRYPTIX 2026 Elimination Round"
                className="w-full rounded border border-[#30343B] bg-[#080808] px-3 py-2 text-sm text-[#F4F1E8] focus:border-[#E5B94E] focus:outline-none disabled:opacity-50"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-xs uppercase text-[#A5A5A5]">
                Description
              </label>
              <textarea
                rows={2}
                disabled={isLocked}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded border border-[#30343B] bg-[#080808] px-3 py-2 text-sm text-[#F4F1E8] focus:border-[#E5B94E] focus:outline-none disabled:opacity-50"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-xs uppercase text-[#A5A5A5]">
                Participant Instructions
              </label>
              <textarea
                rows={3}
                disabled={isLocked}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="w-full rounded border border-[#30343B] bg-[#080808] px-3 py-2 text-sm text-[#F4F1E8] focus:border-[#E5B94E] focus:outline-none disabled:opacity-50"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block font-mono text-xs uppercase text-[#A5A5A5]">
                  Duration (Minutes)
                </label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  required
                  disabled={isLocked}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full rounded border border-[#30343B] bg-[#080808] px-3 py-2 font-mono text-sm text-[#F4F1E8] disabled:opacity-50"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-xs uppercase text-[#A5A5A5]">
                  Expected Clues
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  disabled={isLocked}
                  value={expectedClueCount}
                  onChange={(e) => setExpectedClueCount(Number(e.target.value))}
                  className="w-full rounded border border-[#30343B] bg-[#080808] px-3 py-2 font-mono text-sm text-[#F4F1E8] disabled:opacity-50"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-xs uppercase text-[#A5A5A5]">
                  Qualification Count
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  required
                  disabled={isLocked}
                  value={qualificationCount}
                  onChange={(e) => setQualificationCount(Number(e.target.value))}
                  className="w-full rounded border border-[#30343B] bg-[#080808] px-3 py-2 font-mono text-sm text-[#F4F1E8] disabled:opacity-50"
                />
              </div>
            </div>

            {activeError && (
              <div className="rounded border border-[#E05252]/40 bg-[#E05252]/10 px-3 py-2 text-xs text-[#E05252]">
                {activeError instanceof ApiClientError
                  ? activeError.message
                  : 'Failed to save competition'}
              </div>
            )}

            {!isLocked && (
              <div className="flex gap-3 pt-2">
                <Button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                >
                  {mode === 'create' ? 'Create Competition' : 'Save Settings'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigate(-1)}
                >
                  Cancel
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
