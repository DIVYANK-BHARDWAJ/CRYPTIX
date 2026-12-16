import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Clock, Copy, LogOut, ShieldAlert, Users, Wifi } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/common/loading-state';
import { CryptixLogo } from '@/components/common/cryptix-logo';
import { useTeamLogout, useTeamMe, useTeamRoster } from '@/hooks/use-auth';
import { useEventStatus } from '@/hooks/use-gameplay';

export function WaitingLobbyPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: team, isLoading: teamLoading } = useTeamMe();
  const { data: eventStatus, isError: statusError } = useEventStatus(true);
  const { data: roster } = useTeamRoster(Boolean(team));
  const logoutMutation = useTeamLogout();
  const [copiedInvite, setCopiedInvite] = useState(false);

  useEffect(() => {
    if (!team) return;
    if (team.status === 'DISQUALIFIED') return;
    if (eventStatus?.timing.status === 'LIVE') {
      void qc.invalidateQueries({ queryKey: ['clues', 'current'] });
      navigate('/play/investigation', { replace: true });
    } else if (eventStatus?.timing.status === 'FINISHED') {
      navigate('/play/completed', { replace: true });
    }
  }, [team, eventStatus, navigate, qc]);

  if (teamLoading) {
    return <LoadingState label="Restoring team session..." />;
  }

  if (!team) {
    return <Navigate to="/play/login" replace />;
  }

  if (team.status === 'DISQUALIFIED') {
    return (
      <Card className="mx-auto max-w-xl border-[#E05252]/40 bg-[#111111]">
        <CardHeader>
          <Badge variant="danger" className="w-fit">ACCESS RESTRICTED</Badge>
          <CardTitle className="mt-2 flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-[#E05252]" />
            Competition Access Restricted
          </CardTitle>
          <CardDescription>
            Your team&apos;s competition access has been restricted by the organizers. Please contact
            the event administration team.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const handleLogout = async () => {
    await logoutMutation.mutateAsync();
    navigate('/play/login');
  };

  const isCancelled = eventStatus?.timing.status === 'CANCELLED';

  return (
    <div className="mx-auto max-w-3xl space-y-6 py-2">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#40351F] bg-[#080808] p-4">
        <div className="flex items-center gap-3">
          <CryptixLogo variant="icon" size="sm" />
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-xl font-bold text-[#F4F1E8]">{team.teamName}</h1>
              <Badge variant="default">{team.teamCode}</Badge>
            </div>
            <p className="mt-0.5 font-mono text-xs text-[#A5A5A5]">
              {eventStatus?.eventName ?? 'Operation Briefing Room'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Badge variant={statusError ? 'warning' : 'success'}>
            <Wifi className="mr-1 h-3 w-3" />
            {statusError ? 'RECONNECTING' : 'CONNECTED'}
          </Badge>
          <Button variant="outline" size="sm" onClick={handleLogout}>
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </Button>
        </div>
      </div>

      <Card className="obsidian-classified-card">
        <CardHeader>
          <Badge variant={isCancelled ? 'danger' : 'default'} className="w-fit">
            {isCancelled ? 'OPERATION CANCELLED' : 'AWAITING INVESTIGATION AUTHORIZATION'}
          </Badge>
          <CardTitle className="mt-2 flex items-center gap-2.5 text-2xl">
            <Clock className="h-5 w-5 text-[#E5B94E]" />
            {isCancelled ? 'Competition Cancelled' : 'Investigation Briefing Room'}
          </CardTitle>
          <CardDescription>
            {isCancelled
              ? 'This competition has been cancelled by the organizers.'
              : 'Stand by. Your classified dossier terminal will unlock automatically the moment the organizers authorize competition start.'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-md border border-[#30343B] bg-[#080808] p-4 font-mono text-xs">
              <div className="text-[#858585]">INVESTIGATIONS</div>
              <div className="mt-1.5 text-xl font-bold text-[#F4F1E8]">
                {eventStatus?.expectedClueCount ?? 10}
              </div>
            </div>
            <div className="rounded-md border border-[#30343B] bg-[#080808] p-4 font-mono text-xs">
              <div className="text-[#858585]">DURATION</div>
              <div className="mt-1.5 text-xl font-bold text-[#F4F1E8]">
                {Math.round((eventStatus?.timing.durationSeconds ?? 3600) / 60)} MIN
              </div>
            </div>
            <div className="rounded-md border border-[#40351F] bg-[#080808] p-4 font-mono text-xs">
              <div className="text-[#8C692D]">MAXIMUM SCORE</div>
              <div className="mt-1.5 text-xl font-bold text-[#E5B94E]">
                {eventStatus?.maximumPossibleScore ?? 1000} PTS
              </div>
            </div>
          </div>

          {eventStatus?.participantInstructions && (
            <div className="rounded-md border border-[#40351F] bg-[#080808] p-4">
              <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#E5B94E]">
                ORGANIZER BRIEFING // CLASSIFIED
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#F4F1E8]">
                {eventStatus.participantInstructions}
              </p>
            </div>
          )}

          {roster && (
            <div className="space-y-3 rounded-md border border-[#30343B] bg-[#080808] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[#E5B94E]">
                  <Users className="h-4 w-4" />
                  Team Roster ({roster.activeMemberCount}/{roster.maxTeamSize} · Min {roster.minTeamSize})
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={roster.isEligible ? 'success' : 'warning'}>
                    {roster.isEligible ? 'ELIGIBLE' : `NEEDS ${roster.minTeamSize}+ MEMBERS`}
                  </Badge>
                  <Badge variant="default">REG: {roster.registrationStatus}</Badge>
                </div>
              </div>

              {roster.invitationCode && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#40351F] bg-[#111111] px-3 py-2 font-mono text-xs">
                  <span>
                    INVITE CODE: <strong className="text-[#E5B94E]">{roster.invitationCode}</strong>
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      if (!roster.invitationCode) return;
                      await navigator.clipboard.writeText(roster.invitationCode).catch(() => {});
                      setCopiedInvite(true);
                      setTimeout(() => setCopiedInvite(false), 2000);
                    }}
                  >
                    {copiedInvite ? <Check className="h-3.5 w-3.5 text-[#39C98A]" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedInvite ? 'Copied' : 'Copy'}
                  </Button>
                </div>
              )}

              {roster.members.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {roster.members.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded border border-[#30343B] bg-[#111111] px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-[#F4F1E8]">{m.fullName}</span>
                      <Badge variant="default">{m.isCreator ? 'CREATOR' : 'MEMBER'}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
