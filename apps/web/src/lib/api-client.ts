import type { ApiErrorResponse } from '@cryptix/shared';

const DEFAULT_API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || '/api/v1';

const ALLOWED_FAILOVER_ORIGINS: Record<'primary' | 'backup', string> = {
  primary: 'https://cryptix-api.onrender.com/api/v1',
  backup: 'https://cryptix-api-backup.onrender.com/api/v1',
};

const API_ENDPOINT_STORAGE_KEY = 'cryptix_api_endpoint';

export function getApiBaseUrl(): string {
  if (typeof window === 'undefined') {
    return DEFAULT_API_BASE_URL;
  }

  try {
    const param = new URLSearchParams(window.location.search).get('api');
    if (param === 'backup' || param === 'primary') {
      window.sessionStorage.setItem(API_ENDPOINT_STORAGE_KEY, param);
    }
    const override = window.sessionStorage.getItem(API_ENDPOINT_STORAGE_KEY);
    if (override === 'backup') {
      return ALLOWED_FAILOVER_ORIGINS.backup;
    }
    if (override === 'primary' && import.meta.env.VITE_API_BASE_URL) {
      return ALLOWED_FAILOVER_ORIGINS.primary;
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }

  return DEFAULT_API_BASE_URL;
}

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const memoryCsrfTokens: Record<string, string> = {};

export function getCookieValue(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const prefix = `${name}=`;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return undefined;
}

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly errorCode: string;
  readonly correlationId?: string;
  readonly details?: unknown;

  constructor(params: {
    message: string;
    statusCode: number;
    errorCode: string;
    correlationId?: string;
    details?: unknown;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.statusCode = params.statusCode;
    this.errorCode = params.errorCode;
    this.correlationId = params.correlationId;
    this.details = params.details;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;
  const method = (options.method ?? 'GET').toUpperCase();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string> | undefined) ?? {}),
  };

  const isAdminRoute =
    normalizedPath.startsWith('/admin') || normalizedPath.startsWith('/auth/admin');
  const csrfCookieName = isAdminRoute ? 'cryptix_admin_csrf' : 'cryptix_team_csrf';

  if (STATE_CHANGING_METHODS.has(method)) {
    const csrfToken = getCookieValue(csrfCookieName) || memoryCsrfTokens[csrfCookieName];
    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }
  }

  const response = await fetch(url, {
    ...options,
    method,
    credentials: 'include',
    headers,
  });

  const responseCsrf = response.headers.get('X-CSRF-Token');
  if (responseCsrf) {
    memoryCsrfTokens[csrfCookieName] = responseCsrf;
  }
  if (
    response.status === 401 ||
    normalizedPath === '/auth/team/logout' ||
    normalizedPath === '/auth/admin/logout'
  ) {
    delete memoryCsrfTokens[csrfCookieName];
  }

  if (!response.ok) {
    let errorBody: Partial<ApiErrorResponse> = {};
    try {
      errorBody = (await response.json()) as Partial<ApiErrorResponse>;
    } catch {
      // Non-JSON error response
    }

    throw new ApiClientError({
      message: errorBody.message || `Request failed with status ${response.status}`,
      statusCode: errorBody.statusCode || response.status,
      errorCode: errorBody.errorCode || 'API_ERROR',
      correlationId: errorBody.correlationId,
      details: errorBody.details,
    });
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
