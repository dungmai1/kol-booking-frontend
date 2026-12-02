import type { ApiResponse, AuthTokens } from './types';
import { clearAssistantCaches } from '../ai-assistant/cache';

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8081/api/v1';
export const AUTH_SESSION_KEY = 'kol_auth_session';
export const AUTH_SESSION_CLEARED = 'kol-auth-session-cleared';

export function getAuthSession(): string | null {
  return typeof window === 'undefined' ? null : localStorage.getItem(AUTH_SESSION_KEY);
}

/** Turn backend-relative upload paths (`/uploads/...`) into absolute URLs for display. */
export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/')) {
    try {
      return `${new URL(API_BASE_URL).origin}${url}`;
    } catch {
      return url;
    }
  }
  return url;
}

/** Accept absolute links or backend upload paths returned from `/files/upload`. */
export function isValidContentUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^https?:\/\//i.test(trimmed)) return true;
  return trimmed.startsWith('/uploads/');
}

const TOKEN_KEY = 'kol_access_token';
const REFRESH_KEY = 'kol_refresh_token';

// ─── Token helpers ────────────────────────────────────────────────────────────

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(REFRESH_KEY);
}

export function saveTokens(tokens: Pick<AuthTokens, 'accessToken' | 'refreshToken'>): void {
  localStorage.setItem(TOKEN_KEY, tokens.accessToken);
  localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
}

export function clearTokens(): string {
  const nextSession = crypto.getRandomValues(new Uint32Array(4)).join('-');
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.setItem(AUTH_SESSION_KEY, nextSession);
  clearAssistantCaches();
  window.dispatchEvent(new Event(AUTH_SESSION_CLEARED));
  return nextSession;
}

// ─── Mutation hook (client cache invalidation) ────────────────────────────────

const mutationListeners = new Set<() => void>();

/** Called after every successful non-GET request; the client cache uses it to mark entries stale. */
export function onMutationSuccess(listener: () => void): () => void {
  mutationListeners.add(listener);
  return () => mutationListeners.delete(listener);
}

function notifyMutation(method: string | undefined, path: string) {
  if (!method || method === 'GET' || path.startsWith('/auth/')) return;
  mutationListeners.forEach((listener) => listener());
}

// ─── Core fetch wrapper ───────────────────────────────────────────────────────

type RefreshOutcome = { token: string | null; invalidatedSession?: string };
let refreshing: { session: string | null; promise: Promise<RefreshOutcome> } | undefined;

async function refreshAccessToken(): Promise<RefreshOutcome> {
  const session = getAuthSession();
  const refreshToken = getRefreshToken();
  if (!refreshToken) return { token: null };
  const stillCurrent = () => getAuthSession() === session && getRefreshToken() === refreshToken;

  try {
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    const json = await decodeResponse<AuthTokens>(res);
    if (!stillCurrent()) return { token: null };
    if (typeof json?.data?.accessToken === 'string' && json.data.accessToken &&
        typeof json.data.refreshToken === 'string' && json.data.refreshToken) {
      saveTokens(json.data);
      return { token: json.data.accessToken };
    }
  } catch (error) {
    if (stillCurrent() && error instanceof ApiError && error.kind === 'http' &&
        (error.status === 401 || error.status === 403)) {
      return { token: null, invalidatedSession: clearTokens() };
    }
  }
  return { token: null };
}

/**
 * Refresh the access token if it has become invalid (401).
 * Joins an in-flight refresh so only one HTTP round-trip is made
 * even when multiple callers (SSE hook + regular API) hit 401 simultaneously.
 * Returns the new access token on success, or null if refresh failed.
 */
export async function refreshIfExpired(): Promise<string | null> {
  return (await refreshSession()).token;
}

async function refreshSession(): Promise<RefreshOutcome> {
  const session = getAuthSession();
  if (refreshing?.session === session && refreshing) return refreshing.promise;
  const entry = { session, promise: refreshAccessToken() };
  refreshing = entry;
  try {
    return await entry.promise;
  } finally {
    if (refreshing === entry) refreshing = undefined;
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public errorCode: string | null,
    message: string,
    public kind: 'http' | 'network' | 'aborted' | 'malformed' = 'http',
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Public auth routes where 401 means invalid input/credentials, not an expired session. */
function isPublicAuthPath(path: string): boolean {
  return (
    path === '/auth/login' ||
    path === '/auth/logout' ||
    path === '/auth/refresh' ||
    path === '/auth/register' ||
    path === '/auth/forgot-password' ||
    path === '/auth/reset-password' ||
    path === '/auth/verify-email' ||
    path === '/auth/resend-verification'
  );
}

function transportError(error: unknown, status: number, signal?: AbortSignal | null) {
  return signal?.aborted || (error instanceof Error && error.name === 'AbortError')
    ? new ApiError(status, null, 'Yêu cầu đã bị hủy.', 'aborted')
    : new ApiError(status, null, 'Không thể kết nối với máy chủ.', 'network');
}

async function decodeResponse<T>(res: Response, signal?: AbortSignal | null): Promise<ApiResponse<T> | undefined> {
  if (res.status === 204) return undefined;
  let text: string;
  try {
    text = await res.text();
  } catch (error) {
    throw transportError(error, res.status, signal);
  }
  let json: ApiResponse<T> | undefined;
  try {
    json = JSON.parse(text);
  } catch { /* non-JSON proxy response */ }
  if (typeof json?.success !== 'boolean') {
    throw new ApiError(res.status, null, 'Phản hồi từ máy chủ không hợp lệ.', 'malformed');
  }
  if (!res.ok || !json.success) {
    throw new ApiError(res.status, typeof json.errorCode === 'string' ? json.errorCode : null,
      typeof json.message === 'string' ? json.message : 'Đã xảy ra lỗi');
  }
  return json;
}

type RequestPolicy = { retryUnauthorized?: boolean; signal?: AbortSignal; authenticated?: boolean };

function redirectAfterSessionExpiry() {
  if (typeof window === 'undefined') return;
  const path = window.location.pathname;
  if (path.startsWith('/auth/') || path.startsWith('/reset-password')) return;
  window.location.href = path === '/ai-assistant' ? '/auth/login?redirect=%2Fai-assistant' : '/auth/login';
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  retry = true,
  skipContentType = false,
  authenticated = true,
): Promise<T> {
  const session = getAuthSession();
  const token = authenticated ? getAccessToken() : null;
  const headers: HeadersInit = {
    ...(!skipContentType && { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string>),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch (error) {
    throw transportError(error, 0, options.signal);
  }
  try {
    const json = await decodeResponse<T>(res, options.signal);
    notifyMutation(options.method, path);
    return json?.data as T;
  } catch (error) {
    if (!(error instanceof ApiError) || error.kind !== 'http' ||
        options.signal?.aborted || getAuthSession() !== session) throw error;

    if (authenticated && retry && error.status === 401 && !isPublicAuthPath(path) && getRefreshToken()) {
      const outcome = await refreshSession();
      if (outcome.token && getAuthSession() === session && !options.signal?.aborted) {
        return request<T>(path, options, false, skipContentType, authenticated);
      }
      if (outcome.invalidatedSession && getAuthSession() === outcome.invalidatedSession && !options.signal?.aborted) {
        redirectAfterSessionExpiry();
      }
    }
    if (authenticated && typeof window !== 'undefined' && getAuthSession() === session &&
        (error.errorCode === 'ACCOUNT_BANNED' || error.errorCode === 'ACCOUNT_INACTIVE')) {
      clearTokens();
      if (!window.location.pathname.startsWith('/auth/login')) window.location.href = '/auth/login?blocked=1';
    }
    throw error;
  }
}

// ─── HTTP method helpers ──────────────────────────────────────────────────────

export const api = {
  get<T>(path: string, policy: RequestPolicy = {}): Promise<T> {
    return request<T>(path, { method: 'GET', signal: policy.signal }, policy.retryUnauthorized, false, policy.authenticated);
  },

  post<T>(path: string, body?: unknown, policy: RequestPolicy = {}): Promise<T> {
    return request<T>(path, {
      method: 'POST', signal: policy.signal,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }, policy.retryUnauthorized, false, policy.authenticated);
  },

  put<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, {
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  },

  patch<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, {
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  },

  delete<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, {
      method: 'DELETE',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  },

  /** multipart/form-data upload — skips Content-Type so browser sets boundary */
  upload<T>(path: string, formData: FormData): Promise<T> {
    return request<T>(path, { method: 'POST', body: formData }, true, true);
  },

  /** Build query string from params object, skipping undefined/null values */
  buildQuery(params: Record<string, unknown>): string {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null) continue;
      if (Array.isArray(value)) {
        value.forEach((v) => qs.append(key, String(v)));
      } else {
        qs.set(key, String(value));
      }
    }
    const str = qs.toString();
    return str ? `?${str}` : '';
  },
};
