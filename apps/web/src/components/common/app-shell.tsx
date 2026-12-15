import * as React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Shield, Terminal, Lock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useHealthReady } from '@/hooks/use-health';
import { cn } from '@/lib/utils';

export function AppShell({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { data: health, isLoading, isError } = useHealthReady();

  const navItems = [
    { to: '/', label: 'Briefing', icon: Lock },
    { to: '/play/investigation', label: 'Investigation', icon: Terminal },
    { to: '/admin', label: 'Command', icon: Shield },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#090b10] text-slate-100">
      <header className="sticky top-0 z-30 border-b border-[#232a38] bg-[#090b10]/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded border border-cyan-500/40 bg-cyan-500/10 font-mono text-xs font-bold text-cyan-300">
                CX
              </div>
              <span className="font-mono text-sm font-semibold tracking-widest text-slate-100">
                CRYPTIX
              </span>
            </Link>

            <nav className="hidden items-center gap-1 sm:flex">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.to === '/'
                    ? location.pathname === '/'
                    : location.pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={cn(
                      'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                      active
                        ? 'bg-[#171c26] text-cyan-300'
                        : 'text-slate-400 hover:bg-[#11151d] hover:text-slate-200',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {isLoading ? (
              <Badge variant="muted">API: CHECKING</Badge>
            ) : isError || health?.status !== 'ok' ? (
              <Badge variant="danger">API: OFFLINE</Badge>
            ) : (
              <Badge variant="success">
                SYS: READY ({health.checks?.database.latencyMs ?? 0}ms)
              </Badge>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>

      <footer className="border-t border-[#232a38] py-4 text-center font-mono text-xs text-slate-500">
        CRYPTIX // INVESTIGATE. DECODE. CONQUER.
      </footer>
    </div>
  );
}
