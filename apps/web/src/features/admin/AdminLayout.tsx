import { useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  Award,
  CheckSquare,
  Download,
  FileCode2,
  FolderLock,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Sliders,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/common/loading-state';
import { useAdminLogout, useAdminMe } from '@/hooks/use-auth';
import { useAdminEvents } from '@/hooks/use-admin';
import { cn } from '@/lib/utils';

export function AdminLayout() {
  const { eventId } = useParams<{ eventId?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const { data: admin, isLoading: adminLoading } = useAdminMe();
  const logoutMutation = useAdminLogout();
  const { data: events } = useAdminEvents();

  if (adminLoading) {
    return (
      <div className="min-h-screen bg-[#080C14] p-8">
        <LoadingState label="Verifying administrator session..." />
      </div>
    );
  }

  if (!admin) {
    return <Navigate to="/admin/login" replace />;
  }

  const activeEvent =
    (eventId ? events?.find((e) => e.id === eventId) : undefined) ??
    events?.find((e) => e.status === 'LIVE' || e.status === 'PAUSED') ??
    events?.[0];

  const resolvedEventId = activeEvent?.id;

  const handleLogout = async () => {
    await logoutMutation.mutateAsync();
    navigate('/admin/login');
  };

  const handleEventChange = (nextId: string) => {
    if (!nextId) return;
    navigate(`/admin/events/${nextId}/control`);
  };

  const navItems = [
    {
      label: 'Overview',
      to: '/admin',
      icon: LayoutDashboard,
      enabled: true,
    },
    {
      label: 'Competitions',
      to: '/admin/events',
      icon: Trophy,
      enabled: true,
    },
    {
      label: 'Teams',
      to: resolvedEventId ? `/admin/events/${resolvedEventId}/teams` : '/admin/events',
      icon: Users,
      enabled: Boolean(resolvedEventId),
    },
    {
      label: 'Challenges',
      to: resolvedEventId ? `/admin/events/${resolvedEventId}/clues` : '/admin/events',
      icon: FileCode2,
      enabled: Boolean(resolvedEventId),
    },
    {
      label: 'Event Control',
      to: resolvedEventId ? `/admin/events/${resolvedEventId}/control` : '/admin/events',
      icon: Sliders,
      enabled: Boolean(resolvedEventId),
    },
    {
      label: 'Leaderboard',
      to: resolvedEventId ? `/admin/events/${resolvedEventId}/leaderboard` : '/admin/events',
      icon: Award,
      enabled: Boolean(resolvedEventId),
    },
    {
      label: 'Submissions',
      to: resolvedEventId ? `/admin/events/${resolvedEventId}/submissions` : '/admin/events',
      icon: ListChecks,
      enabled: Boolean(resolvedEventId),
    },
    {
      label: 'Audit Logs',
      to: resolvedEventId ? `/admin/events/${resolvedEventId}/audit` : '/admin/events',
      icon: CheckSquare,
      enabled: Boolean(resolvedEventId),
    },
    {
      label: 'Exports',
      to: resolvedEventId ? `/admin/events/${resolvedEventId}/exports` : '/admin/events',
      icon: Download,
      enabled: Boolean(resolvedEventId),
    },
  ];

  const reservedItems = [
    { label: 'Evidence Management', phase: 'MP 05', icon: FolderLock },
  ];

  return (
    <div className="flex min-h-screen bg-[#080C14] text-[#E2E8F0]">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-[#253142] bg-[#0D1420] transition-transform lg:static lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-[#253142] px-4">
          <Link to="/admin" className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded border border-[#22D3EE]/40 bg-[#22D3EE]/10 font-mono text-xs font-bold text-[#22D3EE]">
              CX
            </div>
            <div>
              <div className="font-mono text-xs font-bold tracking-widest text-[#E2E8F0]">
                CRYPTIX
              </div>
              <div className="font-mono text-[10px] tracking-wider text-[#94A3B8]">
                COMMAND CENTER
              </div>
            </div>
          </Link>
          <button
            type="button"
            className="text-[#94A3B8] lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.to === '/admin'
                ? location.pathname === '/admin'
                : location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.label}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  'flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium transition-colors',
                  active
                    ? 'bg-[#111B2A] text-[#22D3EE] border border-[#253142]'
                    : 'text-[#94A3B8] hover:bg-[#111B2A]/60 hover:text-[#E2E8F0]',
                  !item.enabled && 'pointer-events-none opacity-40',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div className="pt-4">
            <div className="px-3 pb-1.5 font-mono text-[10px] uppercase tracking-wider text-[#94A3B8]/60">
              Upcoming Modules
            </div>
            {reservedItems.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-center justify-between rounded-md px-3 py-2 text-xs text-[#94A3B8]/50"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </span>
                  <span className="rounded border border-[#253142] px-1.5 py-0.5 font-mono text-[10px]">
                    {item.phase}
                  </span>
                </div>
              );
            })}
          </div>
        </nav>

        <div className="border-t border-[#253142] p-3 text-xs">
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="font-mono text-[#E2E8F0]">{admin.username}</span>
            <Badge variant="default">ADMIN</Badge>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="w-full border-[#253142] bg-[#111B2A] text-[#E2E8F0] hover:bg-[#172336]"
            onClick={handleLogout}
            disabled={logoutMutation.isPending}
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[#253142] bg-[#0D1420]/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="text-[#94A3B8] lg:hidden"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#22D3EE]" />
              <label htmlFor="admin-event-select" className="sr-only">
                Active Competition
              </label>
              <select
                id="admin-event-select"
                value={resolvedEventId ?? ''}
                onChange={(e) => handleEventChange(e.target.value)}
                className="rounded border border-[#253142] bg-[#111B2A] px-2.5 py-1 font-mono text-xs text-[#E2E8F0] focus:border-[#22D3EE] focus:outline-none"
              >
                {!events?.length && <option value="">No competitions</option>}
                {events?.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name} ({ev.status})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeEvent && (
              <Badge
                variant={
                  activeEvent.status === 'LIVE'
                    ? 'success'
                    : activeEvent.status === 'PAUSED'
                      ? 'warning'
                      : activeEvent.status === 'READY'
                        ? 'blue'
                        : 'muted'
                }
              >
                {activeEvent.status}
              </Badge>
            )}
            {resolvedEventId && (
              <Link
                to={`/admin/events/${resolvedEventId}/settings`}
                className="hidden font-mono text-xs text-[#94A3B8] hover:text-[#22D3EE] sm:inline"
              >
                Settings
              </Link>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          <Outlet context={{ activeEvent }} />
        </main>
      </div>
    </div>
  );
}
