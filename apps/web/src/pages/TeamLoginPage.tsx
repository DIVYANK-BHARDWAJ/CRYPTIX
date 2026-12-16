import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, Lock, Mail } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/common/loading-state';
import { CryptixLogo } from '@/components/common/cryptix-logo';
import { useTeamLogin, useTeamMe } from '@/hooks/use-auth';
import { ApiClientError } from '@/lib/api-client';

export function TeamLoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { data: team, isLoading } = useTeamMe();
  const loginMutation = useTeamLogin();

  const [mode, setMode] = useState<'team' | 'member'>(
    searchParams.get('mode') === 'member' ? 'member' : 'team',
  );
  const [teamCode, setTeamCode] = useState('');
  const [credential, setCredential] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
      if (mode === 'member') {
        await loginMutation.mutateAsync({ email, password });
      } else {
        await loginMutation.mutateAsync({ teamCode, credential });
      }
      navigate('/play/investigation');
    } catch {
      // Displayed by mutation error state
    }
  };

  return (
    <div className="mx-auto grid max-w-4xl items-center gap-8 py-6 lg:grid-cols-12 lg:py-10">
      <div className="space-y-4 lg:col-span-5">
        <CryptixLogo variant="wordmark" size="md" showTagline />
        <div className="pt-2">
          <Badge variant="default">CLASSIFIED ACCESS PORTAL</Badge>
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#F4F1E8] sm:text-3xl">
          The truth is hidden in the evidence.
        </h1>
        <p className="text-sm leading-relaxed text-[#A5A5A5]">
          Authorized participants only. Present your assigned team identifier and secret access
          credential to enter the NEXORA Technologies investigation terminal.
        </p>
        <div className="rounded-md border border-[#30343B] bg-[#080808] px-3.5 py-2.5 font-mono text-[11px] text-[#858585]">
          CLEARANCE: FOUNDING TEAM // SERVER-SYNCHRONIZED SESSION
        </div>
      </div>

      <div className="lg:col-span-7">
        <Card className="obsidian-classified-card">
          <CardHeader>
            <div className="flex items-center justify-between">
              <Badge variant="default">TEAM AUTHENTICATION</Badge>
              <Lock className="h-4 w-4 text-[#8C692D]" />
            </div>
            <CardTitle className="mt-2 text-xl">Enter Investigation</CardTitle>
            <CardDescription>
              Sign in using the team code and secret credential issued by the organizers.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <div className="mb-4 grid grid-cols-2 gap-2 rounded-md border border-[#30343B] bg-[#080808] p-1">
              <button
                type="button"
                onClick={() => setMode('team')}
                className={`rounded px-3 py-1.5 font-mono text-xs transition-colors ${
                  mode === 'team'
                    ? 'bg-[#E5B94E] font-semibold text-[#080808]'
                    : 'text-[#A5A5A5] hover:text-[#F4F1E8]'
                }`}
              >
                Team Code
              </button>
              <button
                type="button"
                onClick={() => setMode('member')}
                className={`rounded px-3 py-1.5 font-mono text-xs transition-colors ${
                  mode === 'member'
                    ? 'bg-[#E5B94E] font-semibold text-[#080808]'
                    : 'text-[#A5A5A5] hover:text-[#F4F1E8]'
                }`}
              >
                Member Email
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'member' ? (
                <>
                  <div>
                    <label
                      htmlFor="member-email-input"
                      className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]"
                    >
                      Registered Email
                    </label>
                    <Input
                      id="member-email-input"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="alex@college.edu"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="member-password-input"
                      className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]"
                    >
                      Password
                    </label>
                    <Input
                      id="member-password-input"
                      type={showCredential ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="team-code-input"
                      className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]"
                    >
                      Team Code
                    </label>
                    <Input
                      id="team-code-input"
                      type="text"
                      required
                      autoComplete="username"
                      value={teamCode}
                      onChange={(e) => setTeamCode(e.target.value)}
                      placeholder="ORION-001"
                      className="font-mono"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="team-credential-input"
                      className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]"
                    >
                      Team Credential
                    </label>
                    <div className="relative">
                      <Input
                        id="team-credential-input"
                        type={showCredential ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={credential}
                        onChange={(e) => setCredential(e.target.value)}
                        placeholder="CX-XXXX-XXXX-XXXX"
                        className="pr-10 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCredential((v) => !v)}
                        className="absolute right-2.5 top-2.5 rounded p-0.5 text-[#858585] transition-colors hover:text-[#E5B94E]"
                        aria-label={showCredential ? 'Hide credential' : 'Show credential'}
                      >
                        {showCredential ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </>
              )}

              {loginMutation.isError && (
                <div
                  role="alert"
                  className="rounded-md border border-[#E05252]/40 bg-[#E05252]/10 px-3.5 py-2.5 text-xs text-[#E05252]"
                >
                  {loginMutation.error instanceof ApiClientError
                    ? loginMutation.error.message
                    : 'Unable to reach authentication server. Check your connection and retry.'}
                </div>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={loginMutation.isPending}>
                {mode === 'member' ? <Mail className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
                {loginMutation.isPending
                  ? 'Verifying Credential...'
                  : mode === 'member'
                    ? 'Sign In as Member'
                    : 'Authenticate Team'}
              </Button>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-[#858585]">
                <Link to="/play/register" className="text-[#E5B94E] hover:underline">
                  Create or Join a Team →
                </Link>
                <Link to="/" className="transition-colors hover:text-[#E5B94E]">
                  ← Return to Classified Briefing
                </Link>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
