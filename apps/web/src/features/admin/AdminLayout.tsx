import { useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  Award,
  CheckSquare,
  Download,
  FileCode2,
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
import { CryptixLogo } from '@/components/common/cryptix-logo';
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
      <div className="min-h-screen bg-[#000000] p-8">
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

  const navGroups = [
    {
      heading: 'COMMAND CENTER',
      items: [
        { label: 'Overview', to: '/admin', icon: LayoutDashboard, enabled: true },
        { label: 'Competitions', to: '/admin/events', icon: Trophy, enabled: true },
        {
          label: 'Event Control',
          to: resolvedEventId ? `/admin/events/${resolvedEventId}/control` : '/admin/events',
          icon: Sliders,
          enabled: Boolean(resolvedEventId),
        },
      ],
    },
    {
      heading: 'COMPETITION',
      items: [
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
          label: 'Submissions',
          to: resolvedEventId ? `/admin/events/${resolvedEventId}/submissions` : '/admin/events',
          icon: ListChecks,
          enabled: Boolean(resolvedEventId),
        },
      ],
    },
    {
      heading: 'INTELLIGENCE',
      items: [
        {
          label: 'Leaderboard',
          to: resolvedEventId ? `/admin/events/${resolvedEventId}/leaderboard` : '/admin/events',
          icon: Award,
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
      ],
    },
  ];

  return (
    <div className="obsidian-grid-bg flex min-h-screen text-[#F4F1E8]">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/75 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-[#40351F]/70 bg-[#080808] transition-transform lg:static lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-[#40351F]/60 px-4">
          <Link to="/admin" aria-label="CRYPTIX Command Center">
            <CryptixLogo variant="admin" size="sm" />
          </Link>
          <button
            type="button"
            className="text-[#A5A5A5] hover:text-[#F4F1E8] lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto p-3" aria-label="Admin Navigation">
          {navGroups.map((group) => (
            <div key={group.heading} className="space-y-1">
              <div className="px-3 pb-1 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8C692D]">
                {group.heading}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active =
                  item.to === '/admin'
                    ? location.pathname === '/admin'
                    : item.to === '/admin/events'
                      ? location.pathname === '/admin/events' ||
                        location.pathname === '/admin/events/new'
                      : location.pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.label}
                    to={item.to}
                    onClick={() => setSidebarOpen(false)}
                    className={cn(
                      'flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium transition-colors',
                      active
                        ? 'border border-[#40351F] bg-[#1B1B1B] text-[#E5B94E]'
                        : 'text-[#A5A5A5] hover:bg-[#111111] hover:text-[#F4F1E8]',
                      !item.enabled && 'pointer-events-none opacity-40',
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-[#30343B] p-3 text-xs">
          <div className="mb-2.5 flex items-center justify-between px-1">
            <span className="font-mono text-[#F4F1E8]">{admin.username}</span>
            <Badge variant="default">ADMIN</Badge>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={handleLogout}
            disabled={logoutMutation.isPending}
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[#40351F]/60 bg-[#080808]/95 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="text-[#A5A5A5] hover:text-[#F4F1E8] lg:hidden"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#E5B94E]" />
              <label htmlFor="admin-event-select" className="sr-only">
                Active Competition
              </label>
              <select
                id="admin-event-select"
                value={resolvedEventId ?? ''}
                onChange={(e) => handleEventChange(e.target.value)}
                className="rounded-md border border-[#30343B] bg-[#111111] px-2.5 py-1.5 font-mono text-xs text-[#F4F1E8] focus:border-[#E5B94E] focus:outline-none"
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

          <div className="flex items-center gap-3">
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
                className="hidden font-mono text-xs text-[#A5A5A5] transition-colors hover:text-[#E5B94E] sm:inline"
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
