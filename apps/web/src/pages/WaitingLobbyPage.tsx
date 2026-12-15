import { useEffect } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Clock, LogOut, ShieldAlert, Wifi } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/common/loading-state';
import { useTeamLogout, useTeamMe } from '@/hooks/use-auth';
import { useEventStatus } from '@/hooks/use-gameplay';

export function WaitingLobbyPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: team, isLoading: teamLoading } = useTeamMe();
  const { data: eventStatus, isError: statusError } = useEventStatus(true);
  const logoutMutation = useTeamLogout();

  useEffect(() => {
    if (!team) return;
    if (team.status === 'DISQUALIFIED') return;
    if (eventStatus?.timing.status === 'LIVE') {
      void qc.invalidateQueries({ queryKey: ['clues', 'current'] });
      navigate('/play/investigation', { replace: true });
    } else if (eventStatus?.timing.status === 'FINISHED') {
      navigate('/play/completed', { replace: true });
    }
  }, [team, eventStatus, navigate]);

  if (teamLoading) {
    return <LoadingState label="Restoring team session..." />;
  }

  if (!team) {
    return <Navigate to="/play/login" replace />;
  }

  if (team.status === 'DISQUALIFIED') {
    return (
      <Card className="mx-auto max-w-xl border-[#EF4444]/40 bg-[#111B2A]">
        <CardHeader>
          <Badge variant="danger" className="w-fit">ACCESS RESTRICTED</Badge>
          <CardTitle className="mt-2 flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-[#EF4444]" />
            Competition Access Restricted
          </CardTitle>
          <CardDescription className="text-[#94A3B8]">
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

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#253142] pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-[#E2E8F0]">{team.teamName}</h1>
            <Badge variant="default">{team.teamCode}</Badge>
          </div>
          <p className="mt-1 text-xs font-mono text-[#94A3B8]">
            {eventStatus?.eventName ?? 'Operation Staging'}
          </p>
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

      <Card className="border-[#253142] bg-[#111B2A]">
        <CardHeader>
          <Badge variant="blue" className="w-fit">
            {eventStatus?.timing.status === 'CANCELLED' ? 'CANCELLED' : 'WAITING FOR START'}
          </Badge>
          <CardTitle className="mt-2 flex items-center gap-2 text-xl">
            <Clock className="h-5 w-5 text-[#22D3EE]" />
            {eventStatus?.timing.status === 'CANCELLED'
              ? 'Competition Cancelled'
              : 'Investigation Staging Lobby'}
          </CardTitle>
          <CardDescription className="text-[#94A3B8]">
            {eventStatus?.timing.status === 'CANCELLED'
              ? 'This competition has been cancelled by the organizers.'
              : 'Stand by. Your investigation terminal will unlock automatically as soon as the organizers start the competition.'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded border border-[#253142] bg-[#080C14] p-3 font-mono text-xs">
              <div className="text-[#94A3B8]">CHALLENGES</div>
              <div className="mt-1 text-lg font-bold text-[#E2E8F0]">
                {eventStatus?.expectedClueCount ?? 10}
              </div>
            </div>
            <div className="rounded border border-[#253142] bg-[#080C14] p-3 font-mono text-xs">
              <div className="text-[#94A3B8]">DURATION</div>
              <div className="mt-1 text-lg font-bold text-[#E2E8F0]">
                {Math.round((eventStatus?.timing.durationSeconds ?? 3600) / 60)} MIN
              </div>
            </div>
            <div className="rounded border border-[#253142] bg-[#080C14] p-3 font-mono text-xs">
              <div className="text-[#94A3B8]">MAX SCORE</div>
              <div className="mt-1 text-lg font-bold text-[#22D3EE]">
                {eventStatus?.maximumPossibleScore ?? 1000} PTS
              </div>
            </div>
          </div>

          {eventStatus?.participantInstructions && (
            <div className="rounded border border-[#253142] bg-[#080C14] p-4">
              <div className="font-mono text-xs uppercase text-[#22D3EE]">
                Organizer Briefing
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-[#E2E8F0]">
                {eventStatus.participantInstructions}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
