import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CurrentClueResponse,
  EventStatusResponse,
  GameplayStateResponse,
  InvestigationNotebookResponse,
  ParticipantResultResponse,
  SubmitAnswerResponse,
  TeamProgressResponse,
} from '@cryptix/shared';
import { apiRequest } from '@/lib/api-client';

function jitterMs(baseMs: number): number {
  return baseMs + Math.floor(Math.random() * 1200);
}

export function useBroadcastProgressSync(enabled: boolean) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!enabled || typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel('cryptix_progress_sync');
    channel.onmessage = () => {
      void qc.invalidateQueries({ queryKey: ['clues', 'current'] });
      void qc.invalidateQueries({ queryKey: ['teams', 'me', 'progress'] });
      void qc.invalidateQueries({ queryKey: ['event', 'status'] });
    };
    return () => channel.close();
  }, [enabled, qc]);
}

export function notifyTabsProgressChanged(): void {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel('cryptix_progress_sync');
  channel.postMessage({ type: 'PROGRESS_UPDATED', at: Date.now() });
  channel.close();
}

export function useGameplayState(enabled: boolean) {
  const qc = useQueryClient();
  const lastRevRef = useRef<string | null>(null);

  const query = useQuery({
    queryKey: ['clues', 'state'],
    queryFn: () => apiRequest<GameplayStateResponse>('/clues/state'),
    enabled,
    refetchInterval: () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return 30_000;
      }
      return jitterMs(12_000);
    },
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (!query.data) return;
    const rev = `${query.data.state}:${query.data.eventRevision}:${query.data.teamRevision}`;
    if (lastRevRef.current !== null && lastRevRef.current !== rev) {
      void qc.invalidateQueries({ queryKey: ['clues', 'current'] });
      void qc.invalidateQueries({ queryKey: ['teams', 'me', 'progress'] });
      void qc.invalidateQueries({ queryKey: ['teams', 'me', 'notebook'] });
      void qc.invalidateQueries({ queryKey: ['event', 'status'] });
    }
    lastRevRef.current = rev;
  }, [query.data, qc]);

  return query;
}

export function useEventStatus(fastPoll = false, enablePoll = true) {
  return useQuery({
    queryKey: ['event', 'status'],
    queryFn: () => apiRequest<EventStatusResponse>('/event/status'),
    refetchInterval: () => {
      if (!enablePoll) return false;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return 30_000;
      }
      return jitterMs(fastPoll ? 5000 : 15_000);
    },
    refetchIntervalInBackground: enablePoll,
    refetchOnWindowFocus: false,
  });
}

export function useCurrentClue(enabled: boolean, enablePoll = true) {
  return useQuery({
    queryKey: ['clues', 'current'],
    queryFn: () => apiRequest<CurrentClueResponse>('/clues/current'),
    enabled,
    refetchInterval: () => {
      if (!enablePoll) return false;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return 25_000;
      }
      return jitterMs(10_000);
    },
    refetchIntervalInBackground: enablePoll,
    refetchOnWindowFocus: false,
  });
}

export function useTeamProgress(enabled: boolean, enablePoll = true) {
  return useQuery({
    queryKey: ['teams', 'me', 'progress'],
    queryFn: () => apiRequest<TeamProgressResponse>('/teams/me/progress'),
    enabled,
    refetchInterval: () => {
      if (!enablePoll) return false;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return false;
      }
      return jitterMs(20_000);
    },
    refetchOnWindowFocus: false,
  });
}

export function useParticipantResults(enabled: boolean) {
  return useQuery({
    queryKey: ['teams', 'me', 'results'],
    queryFn: () => apiRequest<ParticipantResultResponse>('/teams/me/results'),
    enabled,
  });
}

export function useTeamNotebook(enabled: boolean) {
  return useQuery({
    queryKey: ['teams', 'me', 'notebook'],
    queryFn: () => apiRequest<InvestigationNotebookResponse>('/teams/me/notebook'),
    enabled,
    staleTime: 10_000,
  });
}

export async function downloadCurrentResource(resourceId: string) {
  return apiRequest<{
    resourceId: string;
    downloadUrl: string;
    fileName: string;
    mimeType: string;
    expiresInSeconds: number;
  }>(`/clues/current/resources/${resourceId}/download`);
}

export function useSubmitAnswer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      clueId: string;
      requestId: string;
      answer?: string;
      answers?: Record<string, string>;
    }) =>
      apiRequest<SubmitAnswerResponse>('/clues/answer', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      if (res.result === 'CORRECT' || res.result === 'FINISHED') {
        void qc.invalidateQueries({ queryKey: ['clues', 'current'] });
        void qc.invalidateQueries({ queryKey: ['teams', 'me', 'progress'] });
        void qc.invalidateQueries({ queryKey: ['teams', 'me', 'notebook'] });
        void qc.invalidateQueries({ queryKey: ['event', 'status'] });
        notifyTabsProgressChanged();
      } else {
        void qc.invalidateQueries({ queryKey: ['teams', 'me', 'progress'] });
      }
    },
    onError: () => {
      void qc.invalidateQueries({ queryKey: ['clues', 'current'] });
      void qc.invalidateQueries({ queryKey: ['teams', 'me', 'progress'] });
      void qc.invalidateQueries({ queryKey: ['event', 'status'] });
    },
  });
}
