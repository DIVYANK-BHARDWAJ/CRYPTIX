import { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/lib/query-client';
import { ErrorBoundary } from '@/components/common/error-boundary';
import { AppShell } from '@/components/common/app-shell';
import { LoadingState } from '@/components/common/loading-state';
import { LandingPage } from '@/pages/LandingPage';
import { TeamLoginPage } from '@/pages/TeamLoginPage';
import { RegistrationGatewayPage } from '@/pages/RegistrationGatewayPage';
import { CreateTeamPage } from '@/pages/CreateTeamPage';
import { JoinTeamPage } from '@/pages/JoinTeamPage';
import { TeamRosterPage } from '@/pages/TeamRosterPage';
import { WaitingLobbyPage } from '@/pages/WaitingLobbyPage';
import { InvestigationWorkspacePage } from '@/pages/InvestigationWorkspacePage';
import { CompletionPage } from '@/pages/CompletionPage';
import { ParticipantResultsPage } from '@/pages/ParticipantResultsPage';

const AdminLoginPage = lazy(() =>
  import('@/pages/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage })),
);
const AdminLayout = lazy(() =>
  import('@/features/admin/AdminLayout').then((m) => ({ default: m.AdminLayout })),
);
const AdminOverviewPage = lazy(() =>
  import('@/features/admin/pages/AdminOverviewPage').then((m) => ({
    default: m.AdminOverviewPage,
  })),
);
const AdminEventsListPage = lazy(() =>
  import('@/features/admin/pages/AdminEventsPage').then((m) => ({
    default: m.AdminEventsListPage,
  })),
);
const AdminEventFormPage = lazy(() =>
  import('@/features/admin/pages/AdminEventsPage').then((m) => ({
    default: m.AdminEventFormPage,
  })),
);
const AdminEventControlPage = lazy(() =>
  import('@/features/admin/pages/AdminEventControlPage').then((m) => ({
    default: m.AdminEventControlPage,
  })),
);
const AdminTeamsPage = lazy(() =>
  import('@/features/admin/pages/AdminTeamsPage').then((m) => ({
    default: m.AdminTeamsPage,
  })),
);
const AdminTeamDetailPage = lazy(() =>
  import('@/features/admin/pages/AdminTeamDetailPage').then((m) => ({
    default: m.AdminTeamDetailPage,
  })),
);
const AdminCluesPage = lazy(() =>
  import('@/features/admin/pages/AdminCluesPage').then((m) => ({
    default: m.AdminCluesPage,
  })),
);
const AdminClueEditorPage = lazy(() =>
  import('@/features/admin/pages/AdminClueEditorPage').then((m) => ({
    default: m.AdminClueEditorPage,
  })),
);
const AdminSubmissionsPage = lazy(() =>
  import('@/features/admin/pages/AdminSubmissionsPage').then((m) => ({
    default: m.AdminSubmissionsPage,
  })),
);
const AdminAuditPage = lazy(() =>
  import('@/features/admin/pages/AdminAuditPage').then((m) => ({
    default: m.AdminAuditPage,
  })),
);
const AdminExportsPage = lazy(() =>
  import('@/features/admin/pages/AdminExportsPage').then((m) => ({
    default: m.AdminExportsPage,
  })),
);
const AdminLeaderboardPage = lazy(() =>
  import('@/features/admin/pages/AdminLeaderboardPage').then((m) => ({
    default: m.AdminLeaderboardPage,
  })),
);

export function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Suspense fallback={<LoadingState label="Loading module..." />}>
            <Routes>
              <Route path="/" element={<AppShell><LandingPage /></AppShell>} />
              <Route path="/play" element={<Navigate to="/play/investigation" replace />} />
              <Route path="/play/login" element={<AppShell><TeamLoginPage /></AppShell>} />
              <Route path="/play/register" element={<AppShell><RegistrationGatewayPage /></AppShell>} />
              <Route path="/play/create-team" element={<AppShell><CreateTeamPage /></AppShell>} />
              <Route path="/play/join-team" element={<AppShell><JoinTeamPage /></AppShell>} />
              <Route path="/play/team" element={<AppShell><TeamRosterPage /></AppShell>} />
              <Route path="/play/lobby" element={<AppShell><WaitingLobbyPage /></AppShell>} />
              <Route path="/play/investigation" element={<AppShell><InvestigationWorkspacePage /></AppShell>} />
              <Route path="/play/completed" element={<AppShell><CompletionPage /></AppShell>} />
              <Route path="/play/results" element={<AppShell><ParticipantResultsPage /></AppShell>} />

              <Route path="/admin/login" element={<AppShell><AdminLoginPage /></AppShell>} />

              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<AdminOverviewPage />} />
                <Route path="events" element={<AdminEventsListPage />} />
                <Route path="events/new" element={<AdminEventFormPage mode="create" />} />
                <Route path="events/:eventId/settings" element={<AdminEventFormPage mode="edit" />} />
                <Route path="events/:eventId/control" element={<AdminEventControlPage />} />
                <Route path="events/:eventId/teams" element={<AdminTeamsPage />} />
                <Route path="events/:eventId/teams/:teamId" element={<AdminTeamDetailPage />} />
                <Route path="events/:eventId/clues" element={<AdminCluesPage />} />
                <Route path="events/:eventId/clues/new" element={<AdminClueEditorPage mode="create" />} />
                <Route path="events/:eventId/clues/:clueId" element={<AdminClueEditorPage mode="edit" />} />
                <Route path="events/:eventId/leaderboard" element={<AdminLeaderboardPage />} />
                <Route path="events/:eventId/submissions" element={<AdminSubmissionsPage />} />
                <Route path="events/:eventId/audit" element={<AdminAuditPage />} />
                <Route path="events/:eventId/exports" element={<AdminExportsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
