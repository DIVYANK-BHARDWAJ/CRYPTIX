import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingState } from '@/components/common/loading-state';
import { useAdminLogin, useAdminMe } from '@/hooks/use-auth';
import { ApiClientError } from '@/lib/api-client';

export function AdminLoginPage() {
  const navigate = useNavigate();
  const { data: admin, isLoading } = useAdminMe();
  const loginMutation = useAdminLogin();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  if (isLoading) {
    return <LoadingState label="Checking administrator session..." />;
  }

  if (admin) {
    return <Navigate to="/admin" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await loginMutation.mutateAsync({ username, password });
      navigate('/admin');
    } catch {
      // Handled by mutation error state
    }
  };

  return (
    <div className="mx-auto max-w-md py-8">
      <Card>
        <CardHeader>
          <Badge variant="blue" className="w-fit">PRIVILEGED ACCESS</Badge>
          <CardTitle className="mt-2 flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-blue-400" />
            Administrator Sign-In
          </CardTitle>
          <CardDescription>
            Authenticate with your organizer credentials. Sessions use isolated HttpOnly cookies.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block font-mono text-xs uppercase text-slate-400">
                Username
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="dev_superadmin"
                className="w-full rounded-md border border-[#232a38] bg-[#090b10] px-3 py-2 font-mono text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block font-mono text-xs uppercase text-slate-400">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-md border border-[#232a38] bg-[#090b10] px-3 py-2 font-mono text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            {loginMutation.isError && (
              <div className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {loginMutation.error instanceof ApiClientError
                  ? loginMutation.error.message
                  : 'Administrator authentication failed'}
              </div>
            )}

            <Button type="submit" className="w-full" disabled={loginMutation.isPending}>
              {loginMutation.isPending ? 'Verifying...' : 'Sign In to Command Console'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
