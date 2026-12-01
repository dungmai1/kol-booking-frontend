'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from 'react';
import { authApi } from '@/lib/api/auth';
import {
  ApiError, AUTH_SESSION_CLEARED, AUTH_SESSION_KEY, getAuthSession,
  getAccessToken, getRefreshToken, clearTokens, saveTokens,
} from '@/lib/api/client';
import { discardLegacyAssistantCache } from '@/lib/ai-assistant/cache';
import type { AuthTokens, LoginRequest, RegisterRequest, Role, UserStatus } from '@/lib/api/types';

interface AuthUser {
  userId: number;
  email: string;
  role: Role;
  status: UserStatus;
  emailVerified: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (data: LoginRequest) => Promise<AuthTokens & { emailVerified: boolean }>;
  register: (data: RegisterRequest) => Promise<AuthTokens>;
  logout: () => Promise<void>;
  markEmailVerified: () => void;
  /** Save tokens after backend redirect (e.g. /auth/email-verified#accessToken=...). */
  establishSessionFromTokens: (tokens: AuthTokens, emailVerified?: boolean) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const AUTH_USER_KEY = 'kol_auth_user';

function readPersistedUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(AUTH_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthUser>;
    if (typeof parsed?.userId !== 'number' || typeof parsed?.email !== 'string' || !parsed?.role) return null;
    return parsed as AuthUser;
  } catch {
    return null;
  }
}

function persistUser(user: AuthUser): void {
  try {
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
  } catch {
    // storage unavailable/quota — optimistic restore just finds nothing
  }
}

function clearPersistedUser(): void {
  try {
    localStorage.removeItem(AUTH_USER_KEY);
  } catch {
    // ignore
  }
}

function ensureCurrentSession(session: string | null) {
  if (getAuthSession() !== session) {
    throw new ApiError(0, null, 'Phiên đăng nhập đã thay đổi.', 'aborted');
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let observedSession = getAuthSession();
    let observedAccess = false;
    let validation = 0;
    discardLegacyAssistantCache();

    function onCleared() {
      ++validation;
      observedSession = getAuthSession();
      observedAccess = false;
      clearPersistedUser();
      setUser(null);
      setIsLoading(false);
    }

    async function restore() {
      const session = getAuthSession();
      const hasAccess = Boolean(getAccessToken());
      observedSession = session;
      observedAccess = hasAccess;
      const version = ++validation;
      const current = () => !cancelled && validation === version && getAuthSession() === session;
      // Optimistic: surface the persisted user while /users/me verifies.
      const persisted = hasAccess ? readPersistedUser() : null;
      setUser(persisted);
      setIsLoading(hasAccess && !persisted);
      if (!hasAccess) return;
      try {
        const me = await authApi.getMe();
        const verified: AuthUser = { userId: me.id, email: me.email, role: me.role, status: me.status, emailVerified: me.emailVerified };
        if (current()) {
          setUser(verified);
          persistUser(verified);
        }
      } catch (error) {
        if (current() && error instanceof ApiError && error.kind === 'http' && error.status === 401 && !getRefreshToken()) {
          clearTokens();
        }
      } finally {
        if (current()) setIsLoading(false);
      }
    }

    function onStorage(event: StorageEvent) {
      if (event.key === AUTH_SESSION_KEY || event.key === 'kol_access_token' || event.key === null) {
        if (getAuthSession() !== observedSession || Boolean(getAccessToken()) !== observedAccess) void restore();
      }
    }
    window.addEventListener(AUTH_SESSION_CLEARED, onCleared);
    window.addEventListener('storage', onStorage);
    void restore();
    return () => {
      cancelled = true;
      window.removeEventListener(AUTH_SESSION_CLEARED, onCleared);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const login = useCallback(async (data: LoginRequest): Promise<AuthTokens & { emailVerified: boolean }> => {
    clearTokens();
    clearPersistedUser();
    const session = getAuthSession();
    const tokens = await authApi.login(data);
    ensureCurrentSession(session);
    saveTokens(tokens);
    let emailVerified = false;
    let status: UserStatus = 'ACTIVE';
    try {
      const me = await authApi.getMe();
      emailVerified = me.emailVerified;
      status = me.status;
    } catch { /* fallback to defaults */ }
    ensureCurrentSession(session);
    const user: AuthUser = {
      userId: tokens.userId,
      email: tokens.email,
      role: tokens.role,
      status,
      emailVerified,
    };
    setUser(user);
    persistUser(user);
    return { ...tokens, emailVerified };
  }, []);

  const register = useCallback(async (data: RegisterRequest): Promise<AuthTokens> => {
    clearTokens();
    clearPersistedUser();
    const session = getAuthSession();
    const tokens = await authApi.register(data);
    ensureCurrentSession(session);
    saveTokens(tokens);
    const user: AuthUser = {
      userId: tokens.userId,
      email: tokens.email,
      role: tokens.role,
      status: 'PENDING_VERIFICATION',
      emailVerified: false,
    };
    setUser(user);
    persistUser(user);
    return tokens;
  }, []);

  const markEmailVerified = useCallback(() => {
    setUser((prev) =>
      prev
        ? { ...prev, emailVerified: true, status: prev.status === 'PENDING_VERIFICATION' ? 'ACTIVE' : prev.status }
        : null,
    );
  }, []);

  const establishSessionFromTokens = useCallback((tokens: AuthTokens, emailVerified = true) => {
    clearTokens();
    const session = getAuthSession();
    saveTokens(tokens);
    const user: AuthUser = {
      userId: tokens.userId,
      email: tokens.email,
      role: tokens.role,
      status: 'ACTIVE',
      emailVerified,
    };
    setUser(user);
    persistUser(user);
    authApi
      .getMe()
      .then((me) => {
        if (getAuthSession() !== session) return;
        setUser({
          userId: me.id,
          email: me.email,
          role: me.role,
          status: me.status,
          emailVerified: me.emailVerified,
        });
      })
      .catch(() => {});
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    const refreshToken = getRefreshToken();
    clearTokens();
    clearPersistedUser();
    setUser(null);
    if (refreshToken) {
      try {
        await authApi.logout({ refreshToken });
      } catch {
        // ignore errors on logout
      }
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: user !== null,
        login,
        register,
        logout,
        markEmailVerified,
        establishSessionFromTokens,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
