import { Link, Navigate } from 'react-router-dom';
import { ArrowRight, KeyRound, Lock, ShieldAlert, UserPlus, Users } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/common/loading-state';
import { CryptixLogo } from '@/components/common/cryptix-logo';
import { useRegistrationStatus, useTeamMe } from '@/hooks/use-auth';

export function RegistrationGatewayPage() {
  const { data: team, isLoading: teamLoading } = useTeamMe();
  const { data: regStatus, isLoading: statusLoading } = useRegistrationStatus();

  if (teamLoading || statusLoading) {
    return <LoadingState label="Checking competition registration status..." />;
  }

  if (team) {
    return <Navigate to="/play/team" replace />;
  }

  const status = regStatus?.registrationStatus ?? 'CLOSED';
  const isOpen = Boolean(regStatus?.canRegister);
  const isFrozen = status === 'FROZEN';

  return (
    <div className="mx-auto max-w-5xl space-y-8 py-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#40351F] bg-[#080808] p-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <CryptixLogo variant="icon" size="sm" />
            <Badge variant={isOpen ? 'success' : isFrozen ? 'warning' : 'danger'}>
              REGISTRATION {status}
            </Badge>
            {regStatus?.eventName && (
              <span className="font-mono text-xs text-[#A5A5A5]">{regStatus.eventName}</span>
            )}
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F4F1E8] sm:text-3xl">
            Participant Access Gateway
          </h1>
          <p className="max-w-2xl text-sm text-[#A5A5A5]">
            Form a founding investigation team, join an existing unit with an invitation code, or
            sign in with your registered member credentials.
          </p>
        </div>

        <div className="rounded-md border border-[#30343B] bg-[#111111] px-4 py-3 font-mono text-xs text-[#A5A5A5]">
          <div>
            TEAM SIZE: <span className="text-[#E5B94E]">{regStatus?.minTeamSize ?? 1}–{regStatus?.maxTeamSize ?? 4}</span>
          </div>
          <div className="mt-1">
            REGISTERED: <span className="text-[#F4F1E8]">{regStatus?.registeredTeamsCount ?? 0}</span> teams /{' '}
            <span className="text-[#F4F1E8]">{regStatus?.registeredParticipantsCount ?? 0}</span> members
          </div>
        </div>
      </div>

      {!isOpen && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-lg border border-[#F0A93B]/40 bg-[#F0A93B]/10 px-4 py-3.5 text-sm text-[#F4F1E8]"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#F0A93B]" />
          <div>
            <p className="font-semibold text-[#F0A93B]">
              {isFrozen
                ? 'Team Membership Frozen'
                : 'Self-Service Registration Currently Closed'}
            </p>
            <p className="mt-0.5 text-xs text-[#A5A5A5]">
              {isFrozen
                ? 'Organizers have frozen team rosters prior to competition launch. Existing members may sign in below.'
                : 'New team creations and invitation joins are currently paused. Existing teams and members can still sign in.'}
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-3">
        <Card className="obsidian-classified-card flex flex-col justify-between">
          <CardHeader>
            <div className="flex items-center justify-between">
              <Badge variant="default">NEW UNIT</Badge>
              <Users className="h-4 w-4 text-[#E5B94E]" />
            </div>
            <CardTitle className="mt-2 text-lg">Create a Team</CardTitle>
            <CardDescription>
              Register a new team, create your individual member account, and receive a unique
              invitation code to share with teammates.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link to="/play/create-team">
              <Button className="w-full" disabled={!isOpen}>
                Create Team
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardContent>
        </Card>

        <Card className="obsidian-classified-card flex flex-col justify-between">
          <CardHeader>
            <div className="flex items-center justify-between">
              <Badge variant="default">INVITATION</Badge>
              <UserPlus className="h-4 w-4 text-[#E5B94E]" />
            </div>
            <CardTitle className="mt-2 text-lg">Join Existing Team</CardTitle>
            <CardDescription>
              Use your team&apos;s confidential <span className="font-mono text-[#F4F1E8]">CRX-XXXXXXXX</span>{' '}
              invitation code to create your member account and join their workspace.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link to="/play/join-team">
              <Button variant="outline" className="w-full" disabled={!isOpen}>
                Join Team
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardContent>
        </Card>

        <Card className="obsidian-classified-card flex flex-col justify-between">
          <CardHeader>
            <div className="flex items-center justify-between">
              <Badge variant="success">AUTHENTICATE</Badge>
              <Lock className="h-4 w-4 text-[#39C98A]" />
            </div>
            <CardTitle className="mt-2 text-lg">Member Sign In</CardTitle>
            <CardDescription>
              Already registered? Sign in with your individual email and password or an organizer-issued
              team code.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <Link to="/play/login?mode=member">
              <Button variant="outline" className="w-full">
                <KeyRound className="h-4 w-4" />
                Sign In with Email
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
