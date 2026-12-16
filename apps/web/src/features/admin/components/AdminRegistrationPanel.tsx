import { useEffect, useState } from 'react';
import { Download, KeyRound, Lock, RefreshCw, ShieldOff, Trash2, Unlock, Users } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  useAdminRegistrationOverview,
  useDeactivateMember,
  useRemoveMember,
  useResetMemberPassword,
  useRotateTeamInvite,
  useUpdateRegistrationConfig,
} from '@/hooks/use-admin';
import { ApiClientError } from '@/lib/api-client';

export function AdminRegistrationPanel({ eventId }: { eventId: string }) {
  const [search, setSearch] = useState('');
  const { data, isLoading } = useAdminRegistrationOverview(eventId, search || undefined);
  const updateConfig = useUpdateRegistrationConfig(eventId);
  const rotateInvite = useRotateTeamInvite(eventId);
  const removeMember = useRemoveMember(eventId);
  const deactivateMember = useDeactivateMember(eventId);
  const resetPassword = useResetMemberPassword(eventId);

  const [minSize, setMinSize] = useState(1);
  const [maxSize, setMaxSize] = useState(4);
  const [maxTeams, setMaxTeams] = useState('');
  const [maxParticipants, setMaxParticipants] = useState('');
  const [rotatedCode, setRotatedCode] = useState<{ teamName: string; code: string } | null>(null);
  const [resetTarget, setResetTarget] = useState<{ id: string; email: string } | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setMinSize(data.minTeamSize);
    setMaxSize(data.maxTeamSize);
    setMaxTeams(data.maxRegisteredTeams !== null ? String(data.maxRegisteredTeams) : '');
    setMaxParticipants(
      data.maxTotalParticipants !== null ? String(data.maxTotalParticipants) : '',
    );
  }, [data]);

  if (isLoading || !data) {
    return null;
  }

  const handleSaveConfig = async (
    nextStatus?: 'CLOSED' | 'OPEN' | 'FROZEN',
  ) => {
    setActionError(null);
    try {
      await updateConfig.mutateAsync({
        registrationStatus: nextStatus ?? data.registrationStatus,
        minTeamSize: minSize,
        maxTeamSize: maxSize,
        maxRegisteredTeams: maxTeams.trim() ? Number(maxTeams) : null,
        maxTotalParticipants: maxParticipants.trim() ? Number(maxParticipants) : null,
      });
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : 'Failed to update registration config');
    }
  };

  const apiBase = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || '/api/v1';

  return (
    <Card className="border-[#40351F] bg-[#111111]">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Badge
                variant={
                  data.registrationStatus === 'OPEN'
                    ? 'success'
                    : data.registrationStatus === 'FROZEN'
                      ? 'warning'
                      : 'muted'
                }
              >
                REGISTRATION: {data.registrationStatus}
              </Badge>
              <Badge variant="default">
                {data.registeredTeamsCount} TEAMS · {data.activeParticipantsCount} MEMBERS
              </Badge>
            </div>
            <CardTitle className="mt-2 flex items-center gap-2 text-lg">
              <Users className="h-4 w-4 text-[#E5B94E]" />
              Self-Service Registration &amp; Member Rosters
            </CardTitle>
            <CardDescription>
              Configure team size bounds, capacity limits, registration lifecycle, invitation codes,
              and individual member accounts.
            </CardDescription>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={updateConfig.isPending || data.eventStatus !== 'DRAFT'}
              onClick={() => handleSaveConfig('OPEN')}
            >
              <Unlock className="h-3.5 w-3.5" />
              Open Registration
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={updateConfig.isPending}
              onClick={() => handleSaveConfig('CLOSED')}
            >
              Close
            </Button>
            <Button
              size="sm"
              variant="default"
              disabled={updateConfig.isPending}
              onClick={() => handleSaveConfig('FROZEN')}
            >
              <Lock className="h-3.5 w-3.5" />
              Freeze Registration
            </Button>
            <a href={`${apiBase}/admin/events/${eventId}/registration/export`}>
              <Button size="sm" variant="outline" type="button">
                <Download className="h-3.5 w-3.5" />
                Export Roster CSV
              </Button>
            </a>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid gap-3 rounded-md border border-[#30343B] bg-[#080808] p-3 sm:grid-cols-5">
          <div>
            <label className="mb-1 block font-mono text-[11px] text-[#A5A5A5]">Min Team Size</label>
            <input
              type="number"
              min={1}
              max={20}
              value={minSize}
              onChange={(e) => setMinSize(Number(e.target.value))}
              className="w-full rounded border border-[#30343B] bg-[#111111] px-2.5 py-1.5 font-mono text-xs text-[#F4F1E8]"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[11px] text-[#A5A5A5]">Max Team Size</label>
            <input
              type="number"
              min={1}
              max={20}
              value={maxSize}
              onChange={(e) => setMaxSize(Number(e.target.value))}
              className="w-full rounded border border-[#30343B] bg-[#111111] px-2.5 py-1.5 font-mono text-xs text-[#F4F1E8]"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[11px] text-[#A5A5A5]">Max Teams</label>
            <input
              type="number"
              min={1}
              placeholder="Unlimited"
              value={maxTeams}
              onChange={(e) => setMaxTeams(e.target.value)}
              className="w-full rounded border border-[#30343B] bg-[#111111] px-2.5 py-1.5 font-mono text-xs text-[#F4F1E8]"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[11px] text-[#A5A5A5]">Max Participants</label>
            <input
              type="number"
              min={1}
              placeholder="Unlimited"
              value={maxParticipants}
              onChange={(e) => setMaxParticipants(e.target.value)}
              className="w-full rounded border border-[#30343B] bg-[#111111] px-2.5 py-1.5 font-mono text-xs text-[#F4F1E8]"
            />
          </div>
          <div className="flex items-end">
            <Button
              size="sm"
              className="w-full"
              disabled={updateConfig.isPending}
              onClick={() => handleSaveConfig()}
            >
              Save Limits
            </Button>
          </div>
        </div>

        {actionError && (
          <div className="rounded border border-[#E05252]/40 bg-[#E05252]/10 px-3 py-2 text-xs text-[#E05252]">
            {actionError}
          </div>
        )}

        {rotatedCode && (
          <div className="rounded border border-[#E5B94E]/40 bg-[#E5B94E]/10 px-3 py-2 font-mono text-xs text-[#F4F1E8]">
            New invitation code for <strong>{rotatedCode.teamName}</strong>:{' '}
            <span className="text-[#E5B94E]">{rotatedCode.code}</span>
          </div>
        )}

        {resetTarget && (
          <div className="flex flex-wrap items-center gap-2 rounded border border-[#40351F] bg-[#080808] p-3 text-xs">
            <span className="font-mono text-[#A5A5A5]">Reset password for {resetTarget.email}:</span>
            <input
              type="password"
              minLength={8}
              placeholder="New password (min 8 chars)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="rounded border border-[#30343B] bg-[#111111] px-2.5 py-1 text-xs text-[#F4F1E8]"
            />
            <Button
              size="sm"
              disabled={newPassword.length < 8 || resetPassword.isPending}
              onClick={async () => {
                await resetPassword.mutateAsync({ memberId: resetTarget.id, newPassword });
                setResetTarget(null);
                setNewPassword('');
              }}
            >
              Confirm Reset
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setResetTarget(null)}>
              Cancel
            </Button>
          </div>
        )}

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter registered teams or member email..."
            className="w-full max-w-sm rounded border border-[#30343B] bg-[#080808] px-3 py-1.5 text-xs text-[#F4F1E8]"
          />
        </div>

        <div className="space-y-3">
          {data.teams
            .filter((t) => t.members.length > 0 || t.isSelfRegistered)
            .map((t) => (
              <div key={t.id} className="rounded-md border border-[#30343B] bg-[#080808] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-[#F4F1E8]">{t.teamName}</span>
                    <Badge variant="default">{t.teamCode}</Badge>
                    <Badge variant="muted">
                      {t.activeMemberCount}/{data.maxTeamSize} active
                    </Badge>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={rotateInvite.isPending}
                    onClick={async () => {
                      const res = await rotateInvite.mutateAsync(t.id);
                      setRotatedCode({ teamName: t.teamName, code: res.invitationCode });
                    }}
                  >
                    <RefreshCw className="h-3 w-3" />
                    Rotate Invite Code
                  </Button>
                </div>

                {t.members.length > 0 && (
                  <div className="mt-2.5 space-y-1.5">
                    {t.members.map((m) => (
                      <div
                        key={m.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#30343B]/60 bg-[#111111] px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[#F4F1E8]">{m.fullName}</span>
                          <span className="font-mono text-[#858585]">{m.email}</span>
                          <Badge
                            variant={
                              m.status === 'ACTIVE'
                                ? 'success'
                                : m.status === 'DEACTIVATED'
                                  ? 'danger'
                                  : 'muted'
                            }
                          >
                            {m.status}
                          </Badge>
                        </div>

                        {m.status === 'ACTIVE' && (
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setResetTarget({ id: m.id, email: m.email })}
                            >
                              <KeyRound className="h-3 w-3" />
                              Reset Pass
                            </Button>
                            {data.registrationStatus !== 'FROZEN' && data.eventStatus === 'DRAFT' && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={async () => {
                                  setActionError(null);
                                  try {
                                    await removeMember.mutateAsync({ memberId: m.id });
                                  } catch (err) {
                                    setActionError(
                                      err instanceof ApiClientError ? err.message : 'Remove failed',
                                    );
                                  }
                                }}
                              >
                                <Trash2 className="h-3 w-3 text-[#F0A93B]" />
                                Remove
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={async () => {
                                setActionError(null);
                                try {
                                  await deactivateMember.mutateAsync({ memberId: m.id });
                                } catch (err) {
                                  setActionError(
                                    err instanceof ApiClientError ? err.message : 'Deactivate failed',
                                  );
                                }
                              }}
                            >
                              <ShieldOff className="h-3 w-3 text-[#E05252]" />
                              Deactivate
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
        </div>
      </CardContent>
    </Card>
  );
}
