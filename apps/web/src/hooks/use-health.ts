import { useQuery } from '@tanstack/react-query';
import type { HealthResponse } from '@cryptix/shared';
import { apiRequest } from '@/lib/api-client';

export function useHealthReady() {
  return useQuery({
    queryKey: ['health', 'ready'],
    queryFn: () => apiRequest<HealthResponse>('/health/ready'),
    refetchInterval: 30_000,
  });
}
