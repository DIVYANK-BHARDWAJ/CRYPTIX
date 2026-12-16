import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Check, Copy, Users } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/common/loading-state';
import { useTeamMe, useTeamRoster } from '@/hooks/use-auth';

export function TeamRosterPage() {
  const { data: team, isLoading: teamLoading } = useTeamMe();
  const { data: roster, isLoading: rosterLoading } = useTeamRoster(Boolean(team));
  const [copied, setCopied] = useState(false);

  if (teamLoading || (team && rosterLoading)) {
    return <LoadingState label="Loading team roster..." />;
  }

  if (!team) {
    return <Navigate to="/play/login" replace />;
  }

  const handleCopy = async () => {
    if (!roster?.invitationCode) return;
    try {
      await navigator.clipboard.writeText(roster.invitationCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 py-4">
      <Card className="obsidian-classified-card">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge variant="default">{roster?.teamCode ?? team.teamCode}</Badge>
              <Badge variant={roster?.isEligible ? 'success' : 'warning'}>
                {roster?.isEligible ? 'ELIGIBLE' : `NEEDS ${roster?.minTeamSize ?? 1}+ MEMBERS`}
              </Badge>
            </div>
            <Badge variant="default">
              REGISTRATION {roster?.registrationStatus ?? 'CLOSED'}
            </Badge>
          </div>
          <CardTitle className="mt-2 flex items-center gap-2 text-2xl">
            <Users className="h-5 w-5 text-[#E5B94E]" />
            {roster?.teamName ?? team.teamName}
          </CardTitle>
          <CardDescription>
            All active members share identical investigation access, score, evidence, and notebook.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {roster?.invitationCode && (
            <div className="rounded-lg border border-[#E5B94E]/40 bg-[#080808] p-4">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#A5A5A5]">
                Team Invitation Code (Share with Teammates)
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono text-xl font-bold tracking-widest text-[#E5B94E]">
                  {roster.invitationCode}
                </span>
                <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
                  {copied ? <Check className="h-4 w-4 text-[#39C98A]" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Copied' : 'Copy Code'}
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 font-mono text-xs sm:grid-cols-3">
            <div className="rounded-md border border-[#30343B] bg-[#111111] p-3">
              <div className="text-[#858585]">ACTIVE MEMBERS</div>
              <div className="mt-1 text-base font-semibold text-[#F4F1E8]">
                {roster?.activeMemberCount ?? 0} / {roster?.maxTeamSize ?? 4}
              </div>
            </div>
            <div className="rounded-md border border-[#30343B] bg-[#111111] p-3">
              <div className="text-[#858585]">MIN REQUIRED</div>
              <div className="mt-1 text-base font-semibold text-[#F4F1E8]">
                {roster?.minTeamSize ?? 1}
              </div>
            </div>
            <div className="rounded-md border border-[#30343B] bg-[#111111] p-3">
              <div className="text-[#858585]">EVENT STATUS</div>
              <div className="mt-1 text-base font-semibold text-[#E5B94E]">
                {roster?.eventStatus ?? 'DRAFT'}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="font-mono text-xs uppercase tracking-wider text-[#A5A5A5]">
              Team Member Roster
            </div>
            {roster?.members && roster.members.length > 0 ? (
              roster.members.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#30343B] bg-[#080808] px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-medium text-[#F4F1E8]">{m.fullName}</span>
                    <span className="ml-2 font-mono text-[#858585]">{m.email}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {m.isCreator && <Badge variant="default">CREATOR</Badge>}
                    <Badge variant="success">ACTIVE</Badge>
                  </div>
                </div>
              ))
            ) : (
              <div className="rounded-md border border-[#30343B] bg-[#080808] px-3.5 py-3 text-xs text-[#858585]">
                Organizer-provisioned team session (no individual member roster entries).
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <Link to="/play/lobby" className="flex-1">
              <Button className="w-full">Open Waiting Lobby</Button>
            </Link>
            <Link to="/play/investigation">
              <Button variant="outline">Investigation Workspace</Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
