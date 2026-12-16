import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Check, Copy, ShieldAlert, Users } from 'lucide-react';
import type { CreateTeamRegistrationResponse } from '@cryptix/shared';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/common/loading-state';
import {
  useCreateTeamRegistration,
  useRegistrationStatus,
  useTeamMe,
} from '@/hooks/use-auth';
import { ApiClientError } from '@/lib/api-client';

export function CreateTeamPage() {
  const navigate = useNavigate();
  const { data: team, isLoading: teamLoading } = useTeamMe();
  const { data: regStatus, isLoading: statusLoading } = useRegistrationStatus();
  const createMutation = useCreateTeamRegistration();

  const [teamName, setTeamName] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [createdResult, setCreatedResult] = useState<CreateTeamRegistrationResponse | null>(null);
  const [copied, setCopied] = useState(false);

  if (teamLoading || statusLoading) {
    return <LoadingState label="Checking registration availability..." />;
  }

  if (createdResult) {
    const handleCopy = async () => {
      try {
        await navigator.clipboard.writeText(createdResult.invitationCode);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        // Ignore clipboard errors in headless/restricted browsers
      }
    };

    return (
      <div className="mx-auto max-w-2xl space-y-6 py-4">
        <Card className="obsidian-classified-card border-[#E5B94E]/40">
          <CardHeader>
            <div className="flex items-center justify-between">
              <Badge variant="success">TEAM REGISTERED</Badge>
              <Badge variant="default">{createdResult.roster.registrationStatus}</Badge>
            </div>
            <CardTitle className="mt-2 text-2xl">{createdResult.team.teamName}</CardTitle>
            <CardDescription>
              Your team and individual member account are active. Share the confidential invitation
              code below with teammates so they can join before registration freezes.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="rounded-lg border border-[#E5B94E]/40 bg-[#080808] p-4">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#A5A5A5]">
                Confidential Team Invitation Code
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono text-2xl font-bold tracking-widest text-[#E5B94E]">
                  {createdResult.invitationCode}
                </span>
                <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
                  {copied ? <Check className="h-4 w-4 text-[#39C98A]" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Copied' : 'Copy Code'}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 font-mono text-xs">
              <div className="rounded-md border border-[#30343B] bg-[#111111] p-3">
                <div className="text-[#858585]">ROSTER CAPACITY</div>
                <div className="mt-1 text-base font-semibold text-[#F4F1E8]">
                  {createdResult.roster.activeMemberCount} / {createdResult.roster.maxTeamSize} Members
                </div>
              </div>
              <div className="rounded-md border border-[#30343B] bg-[#111111] p-3">
                <div className="text-[#858585]">TEAM IDENTIFIER</div>
                <div className="mt-1 text-base font-semibold text-[#F4F1E8]">
                  {createdResult.team.teamCode}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-mono text-xs uppercase tracking-wider text-[#A5A5A5]">
                Registered Roster
              </div>
              {createdResult.roster.members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-md border border-[#30343B] bg-[#080808] px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-medium text-[#F4F1E8]">{m.fullName}</span>
                    <span className="ml-2 font-mono text-[#858585]">{m.email}</span>
                  </div>
                  <Badge variant="default">{m.isCreator ? 'CREATOR' : 'MEMBER'}</Badge>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <Button className="flex-1" onClick={() => navigate('/play/lobby')}>
                Continue to Waiting Lobby
              </Button>
              <Link to="/play/team">
                <Button variant="outline">View Team Roster</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (team) {
    return <Navigate to="/play/team" replace />;
  }

  const isOpen = Boolean(regStatus?.canRegister);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createMutation.isPending) return;
    try {
      const res = await createMutation.mutateAsync({
        teamName,
        fullName,
        email,
        password,
        confirmPassword,
      });
      setCreatedResult(res);
    } catch {
      // Handled by mutation error state
    }
  };

  return (
    <div className="mx-auto max-w-xl py-4">
      <Card className="obsidian-classified-card">
        <CardHeader>
          <div className="flex items-center justify-between">
            <Badge variant="default">TEAM REGISTRATION</Badge>
            <Users className="h-4 w-4 text-[#E5B94E]" />
          </div>
          <CardTitle className="mt-2 text-xl">Create Founding Team</CardTitle>
          <CardDescription>
            Register your team and first member account. Email ownership is not independently
            verified in this edition; keep your credentials confidential.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!isOpen ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-md border border-[#F0A93B]/40 bg-[#F0A93B]/10 p-3.5 text-xs text-[#F4F1E8]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#F0A93B]" />
                <span>
                  Registration is currently {regStatus?.registrationStatus ?? 'CLOSED'}. New teams
                  cannot be created at this time.
                </span>
              </div>
              <Link to="/play/register">
                <Button variant="outline" className="w-full">
                  Return to Gateway
                </Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="create-team-name"
                  className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]"
                >
                  Team Name
                </label>
                <Input
                  id="create-team-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="Cipher Vanguard"
                />
              </div>

              <div>
                <label
                  htmlFor="create-full-name"
                  className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]"
                >
                  Your Full Name
                </label>
                <Input
                  id="create-full-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Mercer"
                />
              </div>

              <div>
                <label
                  htmlFor="create-email"
                  className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]"
                >
                  Email Address
                </label>
                <Input
                  id="create-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@college.edu"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="create-password"
                    className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]"
                  >
                    Password (min 8)
                  </label>
                  <Input
                    id="create-password"
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <div>
                  <label
                    htmlFor="create-confirm-password"
                    className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]"
                  >
                    Confirm Password
                  </label>
                  <Input
                    id="create-confirm-password"
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
              </div>

              {createMutation.isError && (
                <div
                  role="alert"
                  className="rounded-md border border-[#E05252]/40 bg-[#E05252]/10 px-3.5 py-2.5 text-xs text-[#E05252]"
                >
                  {createMutation.error instanceof ApiClientError
                    ? createMutation.error.message
                    : 'Unable to complete team registration.'}
                </div>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Provisioning Team...' : 'Create Team & Generate Invite'}
              </Button>

              <div className="flex justify-between pt-1 text-xs text-[#858585]">
                <Link to="/play/join-team" className="hover:text-[#E5B94E]">
                  Have an invitation code? Join team
                </Link>
                <Link to="/play/register" className="hover:text-[#E5B94E]">
                  ← Gateway
                </Link>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
