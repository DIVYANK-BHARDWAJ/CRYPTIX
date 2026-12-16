import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminMeResponse,
  CreateTeamRegistrationResponse,
  JoinTeamResponse,
  PublicRegistrationInfoResponse,
  TeamMeResponse,
  TeamRosterResponse,
} from '@cryptix/shared';
import { ApiClientError, apiRequest } from '@/lib/api-client';

export function useTeamMe() {
  return useQuery({
    queryKey: ['auth', 'team', 'me'],
    queryFn: () => apiRequest<TeamMeResponse>('/auth/team/me'),
    retry: false,
  });
}

export function useTeamLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      payload:
        | { teamCode: string; credential: string; eventId?: string }
        | { email: string; password: string; eventId?: string },
    ) =>
      apiRequest<TeamMeResponse>('/auth/team/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (team) => {
      qc.setQueryData(['auth', 'team', 'me'], team);
      void qc.invalidateQueries({ queryKey: ['clues', 'current'] });
      void qc.invalidateQueries({ queryKey: ['teams', 'me'] });
    },
  });
}

export function useRegistrationStatus() {
  return useQuery({
    queryKey: ['registration', 'status'],
    queryFn: () => apiRequest<PublicRegistrationInfoResponse>('/registration/status'),
    refetchInterval: 30_000,
    refetchOnWindowFocus: false,
  });
}

export function useTeamRoster(enabled = true) {
  return useQuery({
    queryKey: ['teams', 'me', 'roster'],
    queryFn: () => apiRequest<TeamRosterResponse>('/teams/me/roster'),
    enabled,
    refetchInterval: 30_000,
    refetchOnWindowFocus: false,
  });
}

export function useCreateTeamRegistration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      teamName: string;
      fullName: string;
      email: string;
      password: string;
      confirmPassword: string;
      eventId?: string;
    }) =>
      apiRequest<CreateTeamRegistrationResponse>('/registration/create-team', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      qc.setQueryData(['auth', 'team', 'me'], res.team);
      qc.setQueryData(['teams', 'me', 'roster'], res.roster);
      void qc.invalidateQueries({ queryKey: ['registration', 'status'] });
    },
  });
}

export function useJoinTeamRegistration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      invitationCode: string;
      fullName: string;
      email: string;
      password: string;
      confirmPassword: string;
    }) =>
      apiRequest<JoinTeamResponse>('/registration/join-team', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      qc.setQueryData(['auth', 'team', 'me'], res.team);
      qc.setQueryData(['teams', 'me', 'roster'], res.roster);
      void qc.invalidateQueries({ queryKey: ['registration', 'status'] });
    },
  });
}

export function useTeamLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest<void>('/auth/team/logout', {
        method: 'POST',
      }),
    onSettled: () => {
      qc.removeQueries({ queryKey: ['auth', 'team'] });
      qc.removeQueries({ queryKey: ['clues'] });
      qc.removeQueries({ queryKey: ['teams'] });
    },
  });
}

export function useAdminMe() {
  return useQuery({
    queryKey: ['auth', 'admin', 'me'],
    queryFn: () => apiRequest<AdminMeResponse>('/auth/admin/me'),
    retry: (count, error) => {
      if (error instanceof ApiClientError && error.statusCode === 401) return false;
      return count < 1;
    },
  });
}

export function useAdminLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { username: string; password: string }) =>
      apiRequest<AdminMeResponse>('/auth/admin/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (admin) => {
      qc.setQueryData(['auth', 'admin', 'me'], admin);
    },
  });
}

export function useAdminLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest<void>('/auth/admin/logout', {
        method: 'POST',
      }),
    onSettled: () => {
      qc.removeQueries({ queryKey: ['auth', 'admin'] });
    },
  });
}
