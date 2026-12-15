import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, Terminal } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingState } from '@/components/common/loading-state';
import { useTeamLogin, useTeamMe } from '@/hooks/use-auth';
import { ApiClientError } from '@/lib/api-client';

export function TeamLoginPage() {
  const navigate = useNavigate();
  const { data: team, isLoading } = useTeamMe();
  const loginMutation = useTeamLogin();

  const [teamCode, setTeamCode] = useState('');
  const [credential, setCredential] = useState('');
  const [showCredential, setShowCredential] = useState(false);

  if (isLoading) {
    return <LoadingState label="Restoring team session..." />;
  }

  if (team) {
    return <Navigate to="/play/investigation" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginMutation.isPending) return;
    try {
      await loginMutation.mutateAsync({ teamCode, credential });
      navigate('/play/investigation');
    } catch {
      // Displayed by mutation error state
    }
  };

  return (
    <div className="mx-auto max-w-md py-8">
      <Card className="border-[#253142] bg-[#111B2A]">
        <CardHeader>
          <Badge variant="default" className="w-fit">
            TEAM AUTHENTICATION
          </Badge>
          <CardTitle className="mt-2 flex items-center gap-2 text-xl">
            <Terminal className="h-5 w-5 text-[#22D3EE]" />
            Enter Investigation
          </CardTitle>
          <CardDescription>
            Sign in using the team code and secret credential issued by the organizers.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="team-code-input"
                className="mb-1.5 block font-mono text-xs uppercase text-[#94A3B8]"
              >
                Team Code
              </label>
              <input
                id="team-code-input"
                type="text"
                required
                autoComplete="username"
                value={teamCode}
                onChange={(e) => setTeamCode(e.target.value)}
                placeholder="ORION-001"
                className="w-full rounded-md border border-[#253142] bg-[#080C14] px-3 py-2 font-mono text-sm text-[#E2E8F0] placeholder:text-slate-600 focus:border-[#22D3EE] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="team-credential-input"
                className="mb-1.5 block font-mono text-xs uppercase text-[#94A3B8]"
              >
                Team Credential
              </label>
              <div className="relative">
                <input
                  id="team-credential-input"
                  type={showCredential ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={credential}
                  onChange={(e) => setCredential(e.target.value)}
                  placeholder="CX-XXXX-XXXX-XXXX"
                  className="w-full rounded-md border border-[#253142] bg-[#080C14] px-3 py-2 pr-10 font-mono text-sm text-[#E2E8F0] placeholder:text-slate-600 focus:border-[#22D3EE] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowCredential((v) => !v)}
                  className="absolute right-2.5 top-2.5 text-[#94A3B8] hover:text-[#E2E8F0]"
                  aria-label={showCredential ? 'Hide credential' : 'Show credential'}
                >
                  {showCredential ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {loginMutation.isError && (
              <div
                role="alert"
                className="rounded border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#EF4444]"
              >
                {loginMutation.error instanceof ApiClientError
                  ? loginMutation.error.message
                  : 'Unable to reach authentication server. Check your connection and retry.'}
              </div>
            )}

            <Button type="submit" className="w-full" disabled={loginMutation.isPending}>
              <KeyRound className="h-4 w-4" />
              {loginMutation.isPending ? 'Verifying Credential...' : 'Authenticate Team'}
            </Button>

            <div className="pt-2 text-center text-xs text-[#94A3B8]">
              <Link to="/" className="hover:text-[#22D3EE]">
                ← Back to Briefing
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
