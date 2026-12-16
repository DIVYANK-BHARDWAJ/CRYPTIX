import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminAuditLogDto,
  AdminClueDto,
  AdminDashboardResponse,
  AdminEventDto,
  AdminLeaderboardResponse,
  AdminQuestionControlResponse,
  AdminRegistrationOverviewDto,
  AdminSubmissionDto,
  AdminTeamDto,
  AdminVariantSummaryDto,
  AnswerNormalizationMode,
  ClueDifficulty,
  ContentGenerationJobDto,
  EventResultSummaryDto,
  PaginatedResponse,
  ReadinessReportDto,
  ScoreIntegrityReportDto,
} from '@cryptix/shared';
import { apiRequest } from '@/lib/api-client';

export function useAdminEvents() {
  return useQuery({
    queryKey: ['admin', 'events'],
    queryFn: () => apiRequest<AdminEventDto[]>('/admin/events'),
  });
}

export function useAdminEvent(eventId: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'events', eventId],
    queryFn: () => apiRequest<AdminEventDto>(`/admin/events/${eventId}`),
    enabled: Boolean(eventId),
  });
}

export function useAdminDashboard(eventId: string | undefined, isLive = false) {
  return useQuery({
    queryKey: ['admin', 'dashboard', eventId],
    queryFn: () => apiRequest<AdminDashboardResponse>(`/admin/dashboard?eventId=${eventId}`),
    enabled: Boolean(eventId),
    refetchInterval: () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return false;
      }
      return isLive ? 4000 : 15000;
    },
  });
}

export function useAdminReadiness(eventId: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'readiness', eventId],
    queryFn: () => apiRequest<ReadinessReportDto>(`/admin/events/${eventId}/readiness`),
    enabled: Boolean(eventId),
  });
}

export function useCreateEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      name: string;
      description?: string;
      participantInstructions?: string;
      durationSeconds?: number;
      expectedClueCount?: number;
      qualificationCount?: number;
    }) =>
      apiRequest<AdminEventDto>('/admin/events', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'events'] });
    },
  });
}

export function useUpdateEvent(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      name?: string;
      description?: string;
      participantInstructions?: string;
      durationSeconds?: number;
      expectedClueCount?: number;
      qualificationCount?: number;
    }) =>
      apiRequest<AdminEventDto>(`/admin/events/${eventId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'events'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'dashboard', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'readiness', eventId] });
    },
  });
}

export function useEventLifecycleAction(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params: {
      action:
        | 'prepare'
        | 'return-to-draft'
        | 'start'
        | 'pause'
        | 'resume'
        | 'end'
        | 'cancel'
        | 'reset'
        | 'hard-reset';
      reason?: string;
    }) =>
      apiRequest<AdminEventDto>(`/admin/events/${eventId}/${params.action}`, {
        method: 'POST',
        body: JSON.stringify(params.reason ? { reason: params.reason } : {}),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'events'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'dashboard', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'readiness', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'teams'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'submissions'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'leaderboard'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });
}

export function useAdminTeams(
  eventId: string | undefined,
  filters: { search?: string; status?: string; page?: number; pageSize?: number } = {},
) {
  const qs = new URLSearchParams();
  if (eventId) qs.set('eventId', eventId);
  if (filters.search) qs.set('search', filters.search);
  if (filters.status) qs.set('status', filters.status);
  if (filters.page) qs.set('page', String(filters.page));
  if (filters.pageSize) qs.set('pageSize', String(filters.pageSize));

  return useQuery({
    queryKey: ['admin', 'teams', eventId, filters],
    queryFn: () => apiRequest<PaginatedResponse<AdminTeamDto>>(`/admin/teams?${qs.toString()}`),
    enabled: Boolean(eventId),
  });
}

export function useAdminTeamDetail(teamId: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'team', teamId],
    queryFn: () => apiRequest<Record<string, unknown>>(`/admin/teams/${teamId}`),
    enabled: Boolean(teamId),
  });
}

export function useCreateTeam(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      teamName: string;
      teamCode: string;
      captainName?: string;
      participantCount?: number;
      externalRef?: string;
    }) =>
      apiRequest<{ team: AdminTeamDto; oneTimeCredential: string }>('/admin/teams', {
        method: 'POST',
        body: JSON.stringify({ ...payload, eventId }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'teams', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'dashboard', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'readiness', eventId] });
    },
  });
}

export function useValidateTeamImport() {
  return useMutation({
    mutationFn: (payload: { eventId: string; csvContent: string }) =>
      apiRequest<{
        valid: boolean;
        totalRows: number;
        validRows: Array<{ rowNumber: number; teamName: string; teamCode: string }>;
        errors: Array<{ rowNumber: number; teamCode?: string; message: string }>;
      }>('/admin/teams/import/validate', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  });
}

export function useImportTeams(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (csvContent: string) =>
      apiRequest<{
        importedCount: number;
        credentials: Array<{ teamId: string; teamName: string; teamCode: string; credential: string }>;
      }>('/admin/teams/import', {
        method: 'POST',
        body: JSON.stringify({ eventId, csvContent }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'teams', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'dashboard', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'readiness', eventId] });
    },
  });
}

export function useTeamAdminAction(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params: {
      teamId: string;
      action: 'reset-credential' | 'revoke-sessions' | 'disqualify';
      reason: string;
    }) =>
      apiRequest<Record<string, unknown>>(
        `/admin/teams/${params.teamId}/${params.action}`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: params.reason }),
        },
      ),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ['admin', 'teams', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'team', vars.teamId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'dashboard', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });
}

export function useAdminClues(eventId: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'clues', eventId],
    queryFn: () => apiRequest<AdminClueDto[]>(`/admin/clues?eventId=${eventId}`),
    enabled: Boolean(eventId),
  });
}

export function useAdminClue(clueId: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'clue', clueId],
    queryFn: () => apiRequest<AdminClueDto>(`/admin/clues/${clueId}`),
    enabled: Boolean(clueId),
  });
}

export function useCreateClue(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      order: number;
      title: string;
      questionText: string;
      organizerNotes?: string;
      difficulty: ClueDifficulty;
      points: number;
      answerNormalizationMode: AnswerNormalizationMode;
      acceptedAnswers?: string[];
    }) =>
      apiRequest<AdminClueDto>('/admin/clues', {
        method: 'POST',
        body: JSON.stringify({ ...payload, eventId }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'clues', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'dashboard', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'readiness', eventId] });
    },
  });
}

export function useUpdateClue(eventId: string, clueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      title?: string;
      questionText?: string;
      organizerNotes?: string;
      difficulty?: ClueDifficulty;
      points?: number;
      answerNormalizationMode?: AnswerNormalizationMode;
      acceptedAnswers?: string[];
    }) =>
      apiRequest<AdminClueDto>(`/admin/clues/${clueId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'clues', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'clue', clueId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'readiness', eventId] });
    },
  });
}

export function useClueAction(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      clueId: string;
      action: 'publish' | 'unpublish' | 'delete';
    }): Promise<AdminClueDto | void> => {
      if (params.action === 'delete') {
        return apiRequest<void>(`/admin/clues/${params.clueId}`, { method: 'DELETE' });
      }
      return apiRequest<AdminClueDto>(`/admin/clues/${params.clueId}/${params.action}`, {
        method: 'POST',
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'clues', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'dashboard', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'readiness', eventId] });
    },
  });
}

export function useReorderClues(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (clueIds: string[]) =>
      apiRequest<AdminClueDto[]>('/admin/clues/reorder', {
        method: 'POST',
        body: JSON.stringify({ eventId, clueIds }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'clues', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'readiness', eventId] });
    },
  });
}

export function useTestClueAnswer(clueId: string) {
  return useMutation({
    mutationFn: (answer: string) =>
      apiRequest<{ accepted: boolean; normalizationMode: AnswerNormalizationMode }>(
        `/admin/clues/${clueId}/test-answer`,
        {
          method: 'POST',
          body: JSON.stringify({ answer }),
        },
      ),
  });
}

export function useAdminSubmissions(
  eventId: string | undefined,
  filters: { isCorrect?: string; page?: number; pageSize?: number } = {},
) {
  const qs = new URLSearchParams();
  if (eventId) qs.set('eventId', eventId);
  if (filters.isCorrect === 'true' || filters.isCorrect === 'false') {
    qs.set('isCorrect', filters.isCorrect);
  }
  if (filters.page) qs.set('page', String(filters.page));
  if (filters.pageSize) qs.set('pageSize', String(filters.pageSize));

  return useQuery({
    queryKey: ['admin', 'submissions', eventId, filters],
    queryFn: () =>
      apiRequest<PaginatedResponse<AdminSubmissionDto>>(`/admin/submissions?${qs.toString()}`),
    enabled: Boolean(eventId),
  });
}

export function useAdminAuditLogs(
  eventId: string | undefined,
  filters: { action?: string; search?: string; page?: number } = {},
) {
  const qs = new URLSearchParams();
  if (eventId) qs.set('eventId', eventId);
  if (filters.action) qs.set('action', filters.action);
  if (filters.search) qs.set('search', filters.search);
  if (filters.page) qs.set('page', String(filters.page));

  return useQuery({
    queryKey: ['admin', 'audit', eventId, filters],
    queryFn: () =>
      apiRequest<PaginatedResponse<AdminAuditLogDto>>(`/admin/audit?${qs.toString()}`),
  });
}

export function useAdminLeaderboard(
  eventId: string | undefined,
  filters: {
    search?: string;
    teamStatus?: string;
    qualificationStatus?: string;
    page?: number;
    pageSize?: number;
  } = {},
  isLive = false,
) {
  const qs = new URLSearchParams();
  if (filters.search) qs.set('search', filters.search);
  if (filters.teamStatus) qs.set('teamStatus', filters.teamStatus);
  if (filters.qualificationStatus) qs.set('qualificationStatus', filters.qualificationStatus);
  if (filters.page) qs.set('page', String(filters.page));
  if (filters.pageSize) qs.set('pageSize', String(filters.pageSize));

  return useQuery({
    queryKey: ['admin', 'leaderboard', eventId, filters],
    queryFn: () =>
      apiRequest<AdminLeaderboardResponse>(
        `/admin/events/${eventId}/leaderboard?${qs.toString()}`,
      ),
    enabled: Boolean(eventId),
    refetchInterval: () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return false;
      }
      return isLive ? 4000 : 15000;
    },
  });
}

export function useVerifyScoreIntegrity(eventId: string) {
  return useMutation({
    mutationFn: () =>
      apiRequest<ScoreIntegrityReportDto>(`/admin/events/${eventId}/integrity`),
  });
}

export function useFinalizeResults(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest<EventResultSummaryDto>(`/admin/events/${eventId}/results/finalize`, {
        method: 'POST',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'leaderboard', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });
}

export function usePublishResults(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest<EventResultSummaryDto>(`/admin/events/${eventId}/results/publish`, {
        method: 'POST',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'leaderboard', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'audit'] });
    },
  });
}

export function useAdminVariants(eventId: string | undefined, clueOrder?: number) {
  return useQuery({
    queryKey: ['admin', 'variants', eventId, clueOrder ?? 'all'],
    queryFn: () => {
      const qs = clueOrder ? `?clueOrder=${clueOrder}` : '';
      return apiRequest<AdminVariantSummaryDto[]>(`/admin/events/${eventId}/variants${qs}`);
    },
    enabled: Boolean(eventId),
  });
}

export function useAdminGenerationJobs(eventId: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'variant-jobs', eventId],
    queryFn: () => apiRequest<ContentGenerationJobDto[]>(`/admin/events/${eventId}/variants/jobs`),
    enabled: Boolean(eventId),
  });
}

export function useImportProductionBank(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest<{ eventId: string; importedClues: number }>(`/admin/events/${eventId}/content/import`, {
        method: 'POST',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'clues', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'readiness', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'dashboard', eventId] });
    },
  });
}

export function useGenerateVariants(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (regenerate?: boolean) =>
      apiRequest<ContentGenerationJobDto>(
        `/admin/events/${eventId}/variants/generate${regenerate ? '?regenerate=true' : ''}`,
        { method: 'POST' },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'variants', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'variant-jobs', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'readiness', eventId] });
    },
  });
}

export function useVerifyVariants(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest<{ eventId: string; total: number; verifiedCount: number; failedCount: number }>(
        `/admin/events/${eventId}/variants/verify`,
        { method: 'POST' },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'variants', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'readiness', eventId] });
    },
  });
}

export async function fetchVariantResourcePreviewUrl(eventId: string, resourceId: string) {
  return apiRequest<{
    resourceId: string;
    fileName: string;
    mimeType: string;
    downloadUrl: string;
    expiresInSeconds: number;
  }>(`/admin/events/${eventId}/variants/resources/${resourceId}/preview`);
}

export function useAdminRegistrationOverview(eventId: string | undefined, search?: string) {
  const qs = new URLSearchParams();
  if (search) qs.set('search', search);
  return useQuery({
    queryKey: ['admin', 'registration', eventId, search],
    queryFn: () =>
      apiRequest<AdminRegistrationOverviewDto>(
        `/admin/events/${eventId}/registration${qs.toString() ? `?${qs.toString()}` : ''}`,
      ),
    enabled: Boolean(eventId),
  });
}

export function useUpdateRegistrationConfig(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      registrationStatus?: 'CLOSED' | 'OPEN' | 'FROZEN';
      minTeamSize?: number;
      maxTeamSize?: number;
      maxRegisteredTeams?: number | null;
      maxTotalParticipants?: number | null;
      reason?: string;
    }) =>
      apiRequest<AdminRegistrationOverviewDto>(`/admin/events/${eventId}/registration/config`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'registration', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'readiness', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'event', eventId] });
    },
  });
}

export function useRotateTeamInvite(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (teamId: string) =>
      apiRequest<{ invitationCode: string }>(
        `/admin/events/${eventId}/teams/${teamId}/rotate-invite`,
        { method: 'POST' },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'registration', eventId] });
    },
  });
}

export function useRemoveMember(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { memberId: string; reason?: string }) =>
      apiRequest(`/admin/events/${eventId}/members/${payload.memberId}/remove`, {
        method: 'POST',
        body: JSON.stringify({ reason: payload.reason }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'registration', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'teams', eventId] });
    },
  });
}

export function useDeactivateMember(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { memberId: string; reason?: string }) =>
      apiRequest(`/admin/events/${eventId}/members/${payload.memberId}/deactivate`, {
        method: 'POST',
        body: JSON.stringify({ reason: payload.reason }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'registration', eventId] });
    },
  });
}

export function useResetMemberPassword(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { memberId: string; newPassword: string }) =>
      apiRequest(`/admin/events/${eventId}/members/${payload.memberId}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: payload.newPassword }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'registration', eventId] });
    },
  });
}

export function useQuestionControl(eventId: string | undefined, isLive = false) {
  return useQuery({
    queryKey: ['admin', 'question-control', eventId],
    queryFn: () =>
      apiRequest<AdminQuestionControlResponse>(`/admin/events/${eventId}/question-control`),
    enabled: Boolean(eventId),
    refetchInterval: () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return false;
      }
      return isLive ? 4000 : 15000;
    },
  });
}

export function useReleaseQuestion(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (clueId: string) =>
      apiRequest(`/admin/events/${eventId}/clues/${clueId}/release`, {
        method: 'POST',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'question-control', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'dashboard', eventId] });
    },
  });
}

export function useCloseQuestion(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (clueId: string) =>
      apiRequest(`/admin/events/${eventId}/clues/${clueId}/close`, {
        method: 'POST',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'question-control', eventId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'dashboard', eventId] });
    },
  });
}
