import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { KeyRound, Shield } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/common/loading-state';
import { CryptixLogo } from '@/components/common/cryptix-logo';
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
    <div className="mx-auto max-w-md space-y-6 py-8">
      <div className="flex justify-center">
        <CryptixLogo variant="admin" size="md" />
      </div>

      <Card className="obsidian-classified-card">
        <CardHeader>
          <div className="flex items-center justify-between">
            <Badge variant="default">RESTRICTED COMMAND ACCESS</Badge>
            <Shield className="h-4 w-4 text-[#E5B94E]" />
          </div>
          <CardTitle className="mt-2 flex items-center gap-2 text-xl">
            <KeyRound className="h-4 w-4 text-[#E5B94E]" />
            Administrator Sign-In
          </CardTitle>
          <CardDescription>
            Authenticate with your organizer credentials. Sessions use isolated HttpOnly cookies.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]">
                Username
              </label>
              <Input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="dev_superadmin"
                className="font-mono"
              />
            </div>
            <div>
              <label className="mb-1.5 block font-mono text-xs uppercase tracking-wider text-[#A5A5A5]">
                Password
              </label>
              <Input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="font-mono"
              />
            </div>

            {loginMutation.isError && (
              <div
                role="alert"
                className="rounded-md border border-[#E05252]/40 bg-[#E05252]/10 px-3.5 py-2.5 text-xs text-[#E05252]"
              >
                {loginMutation.error instanceof ApiClientError
                  ? loginMutation.error.message
                  : 'Administrator authentication failed'}
              </div>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={loginMutation.isPending}>
              {loginMutation.isPending ? 'Verifying...' : 'Sign In to Command Console'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
