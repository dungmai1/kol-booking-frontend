'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useNotifications, type UseNotificationsResult } from '@/hooks/use-notifications';

/**
 * Mounts the notification stream (SSE) once for the whole app instead of once
 * per page: `Header` is rendered by every route, so a per-page hook re-opened
 * `EventSource /notifications/stream` on every client-side navigation.
 * The provider lives in the root layout, which persists across navigations.
 */
const NotificationsContext = createContext<UseNotificationsResult | null>(null);

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const notifications = useNotifications();
  return <NotificationsContext.Provider value={notifications}>{children}</NotificationsContext.Provider>;
}

export function useNotificationsContext(): UseNotificationsResult {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error('useNotificationsContext must be used within NotificationsProvider');
  return ctx;
}
