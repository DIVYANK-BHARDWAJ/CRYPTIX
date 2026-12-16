import * as React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Shield, Terminal, Lock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { CryptixLogo } from '@/components/common/cryptix-logo';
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
    <div className="obsidian-grid-bg flex min-h-screen flex-col text-[#F4F1E8]">
      <header className="sticky top-0 z-30 border-b border-[#40351F]/60 bg-[#080808]/95">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link to="/" aria-label="CRYPTIX Home">
              <CryptixLogo variant="wordmark" size="sm" />
            </Link>

            <nav className="hidden items-center gap-1 sm:flex" aria-label="Primary">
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
                        ? 'border border-[#40351F] bg-[#1B1B1B] text-[#E5B94E]'
                        : 'text-[#A5A5A5] hover:bg-[#111111] hover:text-[#F4F1E8]',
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
              <Badge variant="muted">SYS: CHECKING</Badge>
            ) : isError || health?.status !== 'ok' ? (
              <Badge variant="danger">SYS: OFFLINE</Badge>
            ) : (
              <Badge variant="success">
                SYS: ONLINE ({health.checks?.database.latencyMs ?? 0}ms)
              </Badge>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>

      <footer className="border-t border-[#30343B]/60 bg-[#080808] py-4 text-center font-mono text-[11px] tracking-[0.2em] text-[#858585]">
        CRYPTIX // NEXORA TECHNOLOGIES // INVESTIGATE. DECODE. CONQUER.
      </footer>
    </div>
  );
}
