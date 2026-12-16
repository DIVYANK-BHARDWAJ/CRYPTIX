import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ShieldAlert, UserPlus } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/common/loading-state';
import {
  useJoinTeamRegistration,
  useRegistrationStatus,
  useTeamMe,
} from '@/hooks/use-auth';
import { ApiClientError } from '@/lib/api-client';

export function JoinTeamPage() {
  const navigate = useNavigate();
  const { data: team, isLoading: teamLoading } = useTeamMe();
  const { data: regStatus, isLoading: statusLoading } = useRegistrationStatus();
  const joinMutation = useJoinTeamRegistration();

  const [invitationCode, setInvitationCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  if (teamLoading || statusLoading) {
    return <LoadingState label="Checking team registration availability..." />;
  }

  if (team) {
    return <Navigate to="/play/team" replace />;
  }

  const isOpen = regStatus?.registrationStatus === 'OPEN';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joinMutation.isPending) return;
    try {
      await joinMutation.mutateAsync({
        invitationCode: invitationCode.trim().toUpperCase(),
        fullName,
        email,
        password,
        confirmPassword,
      });
      navigate('/play/lobby');
    } catch {
      // Handled by mutation error state
    }
  };

  return (
    <div className="mx-auto max-w-xl py-4">
      <Card className="obsidian-classified-card">
        <CardHeader>
          <div className="flex items-center justify-between">
            <Badge variant="default">INVITATION JOIN</Badge>
            <UserPlus className="h-4 w-4 text-[#E5B94E]" />
          </div>
          <CardTitle className="mt-2 text-xl">Join an Existing Team</CardTitle>
          <CardDescription>
            Enter the confidential <span className="font-mono text-[#F4F1E8]">CRX-XXXXXXXX</span>{' '}
            invitation code provided by your teammate to create your individual account.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!isOpen ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-md border border-[#F0A93B]/40 bg-[#F0A93B]/10 p-3.5 text-xs text-[#F4F1E8]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#F0A93B]" />
                <span>
                  Team membership is currently {regStatus?.registrationStatus ?? 'CLOSED'}. Joining
                  via invitation code is unavailable.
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
                  htmlFor="join-invite-code"
                  className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]"
                >
                  Team Invitation Code
                </label>
                <Input
                  id="join-invite-code"
                  type="text"
                  required
                  minLength={6}
                  maxLength={32}
                  value={invitationCode}
                  onChange={(e) => setInvitationCode(e.target.value)}
                  placeholder="CRX-A7K9M2P4"
                  className="font-mono uppercase"
                />
              </div>

              <div>
                <label
                  htmlFor="join-full-name"
                  className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]"
                >
                  Your Full Name
                </label>
                <Input
                  id="join-full-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jordan Vance"
                />
              </div>

              <div>
                <label
                  htmlFor="join-email"
                  className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]"
                >
                  Email Address
                </label>
                <Input
                  id="join-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jordan@college.edu"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="join-password"
                    className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]"
                  >
                    Password (min 8)
                  </label>
                  <Input
                    id="join-password"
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
                    htmlFor="join-confirm-password"
                    className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]"
                  >
                    Confirm Password
                  </label>
                  <Input
                    id="join-confirm-password"
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
              </div>

              {joinMutation.isError && (
                <div
                  role="alert"
                  className="rounded-md border border-[#E05252]/40 bg-[#E05252]/10 px-3.5 py-2.5 text-xs text-[#E05252]"
                >
                  {joinMutation.error instanceof ApiClientError
                    ? joinMutation.error.message
                    : 'Unable to join team.'}
                </div>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={joinMutation.isPending}>
                {joinMutation.isPending ? 'Joining Team...' : 'Join Team & Enter Lobby'}
              </Button>

              <div className="flex justify-between pt-1 text-xs text-[#858585]">
                <Link to="/play/create-team" className="hover:text-[#E5B94E]">
                  Need a new team? Create one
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
