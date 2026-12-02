'use client';

import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { AUTH_SESSION_CLEARED, AUTH_SESSION_KEY, getAuthSession, onMutationSuccess } from '@/lib/api/client';

/**
 * Client request cache for class-A (catalogue) reads — perf-analysis/DECISIONS.md D1.
 *
 * - Serve the last copy immediately, revalidate in the background once it is older than `staleTime`.
 * - One in-flight request per key (single-flight); a response for a key the UI has moved away from
 *   still fills the cache but is never painted, because the hook always reads the current key.
 * - Every key is scoped to the auth session, and the whole cache is dropped when the session changes,
 *   so one account can never be served another account's entries.
 * - Any successful mutation marks every entry stale; the screens that are mounted revalidate behind
 *   the current content.
 *
 * Class-B reads (wallet, payments, bookings, applications, withdrawals, admin queues, /users/me) must
 * NOT go through this cache: they keep fetching fresh on every mount.
 */

export const STALE = {
  /** Search results, public profiles, reviews. */
  catalogue: 30_000,
  /** Categories, featured lists. */
  reference: 5 * 60_000,
  /** The signed-in user's own profile: until a mutation, 30s backstop. */
  own: 30_000,
} as const;

const MAX_ENTRIES = 150;

type Entry = {
  data?: unknown;
  error?: unknown;
  updatedAt: number;
  invalidated: boolean;
  promise?: Promise<unknown>;
  listeners: Set<() => void>;
  /** Snapshot object handed to React; replaced on every change so useSyncExternalStore sees it. */
  snapshot: Snapshot<unknown>;
};

type Snapshot<T> = { data: T | undefined; error: unknown; isFetching: boolean; updatedAt: number };

const EMPTY: Snapshot<never> = { data: undefined, error: undefined, isFetching: false, updatedAt: 0 };

const store = new Map<string, Entry>();

function scoped(key: string): string {
  return `${getAuthSession() ?? 'anon'}::${key}`;
}

function entryFor(fullKey: string): Entry {
  let entry = store.get(fullKey);
  if (!entry) {
    entry = { updatedAt: 0, invalidated: false, listeners: new Set(), snapshot: EMPTY };
    store.set(fullKey, entry);
    evict();
  } else {
    // Map keeps insertion order: re-insert to mark as most recently used.
    store.delete(fullKey);
    store.set(fullKey, entry);
  }
  return entry;
}

function evict() {
  if (store.size <= MAX_ENTRIES) return;
  for (const [key, entry] of store) {
    if (store.size <= MAX_ENTRIES) break;
    if (entry.listeners.size === 0 && !entry.promise) store.delete(key);
  }
}

function publish(entry: Entry) {
  entry.snapshot = {
    data: entry.data,
    error: entry.error,
    isFetching: !!entry.promise,
    updatedAt: entry.updatedAt,
  };
  entry.listeners.forEach((listener) => listener());
}

function isStale(entry: Entry, staleTime: number) {
  return entry.invalidated || entry.updatedAt === 0 || Date.now() - entry.updatedAt > staleTime;
}

function run<T>(fullKey: string, entry: Entry, fetcher: () => Promise<T>): Promise<T> {
  if (entry.promise) return entry.promise as Promise<T>;
  const session = getAuthSession();
  const promise = fetcher().then(
    (data) => {
      if (store.get(fullKey) === entry && getAuthSession() === session) {
        entry.data = data;
        entry.error = undefined;
        entry.updatedAt = Date.now();
        entry.invalidated = false;
      }
      return data;
    },
    (error) => {
      if (store.get(fullKey) === entry) entry.error = error;
      throw error;
    },
  ).finally(() => {
    if (entry.promise === promise) {
      entry.promise = undefined;
      publish(entry);
    }
  });
  entry.promise = promise;
  publish(entry);
  return promise;
}

/** Resolve from cache when fresh, otherwise fetch (joining any in-flight request). */
export function fetchQuery<T>(key: string, fetcher: () => Promise<T>, staleTime: number): Promise<T> {
  const fullKey = scoped(key);
  const entry = entryFor(fullKey);
  if (entry.data !== undefined && !isStale(entry, staleTime)) return Promise.resolve(entry.data as T);
  return run(fullKey, entry, fetcher);
}

/** Warm the cache ahead of a likely navigation. Errors are swallowed. */
export function prefetchQuery<T>(key: string, fetcher: () => Promise<T>, staleTime: number): void {
  fetchQuery(key, fetcher, staleTime).catch(() => {});
}

/** Synchronous read, e.g. to seed state before the first render. */
export function peekQuery<T>(key: string): T | undefined {
  return store.get(scoped(key))?.data as T | undefined;
}

/** Mark entries stale (all, or those whose key starts with `prefix`); mounted screens revalidate. */
export function invalidateQueries(prefix?: string) {
  for (const [fullKey, entry] of store) {
    const key = fullKey.slice(fullKey.indexOf('::') + 2);
    if (prefix && !key.startsWith(prefix)) continue;
    entry.invalidated = true;
    publish(entry);
  }
}

export function clearQueries() {
  store.clear();
}

if (typeof window !== 'undefined') {
  onMutationSuccess(() => invalidateQueries());
  window.addEventListener(AUTH_SESSION_CLEARED, clearQueries);
  window.addEventListener('storage', (event) => {
    if (event.key === AUTH_SESSION_KEY || event.key === null) clearQueries();
  });
}

type QueryOptions = {
  staleTime: number;
  /** While the key changes, keep showing the previous key's data instead of `undefined`. */
  keepPreviousData?: boolean;
  enabled?: boolean;
};

export type QueryResult<T> = {
  data: T | undefined;
  error: unknown;
  /** No data to show yet (first load for this key without a previous result). */
  isLoading: boolean;
  /** A request is in flight (initial load or background revalidation). */
  isFetching: boolean;
  /** `data` belongs to the previous key while the current one loads. */
  isPlaceholder: boolean;
  refetch: () => Promise<unknown>;
};

/**
 * Subscribe a component to a cached query. `key: null` disables it.
 * The fetcher must be a pure function of the key.
 */
export function useQuery<T>(key: string | null, fetcher: () => Promise<T>, options: QueryOptions): QueryResult<T> {
  const { staleTime, keepPreviousData = false, enabled = true } = options;
  const active = enabled && key !== null;
  const fullKey = active ? scoped(key) : null;

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const subscribe = useCallback(
    (listener: () => void) => {
      if (!fullKey) return () => {};
      const entry = entryFor(fullKey);
      entry.listeners.add(listener);
      return () => entry.listeners.delete(listener);
    },
    [fullKey],
  );
  const getSnapshot = useCallback(
    () => (fullKey ? (store.get(fullKey)?.snapshot as Snapshot<T> | undefined) ?? EMPTY : EMPTY),
    [fullKey],
  );
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY as Snapshot<T>);

  // Fetch when the key is new, stale or invalidated. Re-evaluated whenever the snapshot changes,
  // so an invalidation published by a mutation triggers a background revalidation here.
  // A failed key is retried once per mount (not in a loop); `refetch` retries on demand.
  const attempted = useRef<string | null>(null);
  useEffect(() => {
    if (!fullKey) return;
    const entry = entryFor(fullKey);
    if (entry.promise) return;
    const failed = entry.error !== undefined && entry.data === undefined && !entry.invalidated;
    if (failed && attempted.current === fullKey) return;
    if (!failed && !isStale(entry, staleTime)) return;
    attempted.current = fullKey;
    run(fullKey, entry, () => fetcherRef.current()).catch(() => {});
  }, [fullKey, snapshot, staleTime]);

  // Revalidate stale data when the tab becomes visible again.
  useEffect(() => {
    if (!fullKey) return;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const entry = store.get(fullKey);
      if (entry && !entry.promise && isStale(entry, staleTime)) {
        run(fullKey, entry, () => fetcherRef.current()).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [fullKey, staleTime]);

  const previous = useRef<T | undefined>(undefined);
  if (snapshot.data !== undefined) previous.current = snapshot.data;

  const placeholder = keepPreviousData && snapshot.data === undefined ? previous.current : undefined;
  const data = snapshot.data ?? placeholder;

  const refetch = useCallback(() => {
    if (!fullKey) return Promise.resolve(undefined);
    const entry = entryFor(fullKey);
    entry.invalidated = true;
    entry.error = undefined;
    return run(fullKey, entry, () => fetcherRef.current()).catch(() => {});
  }, [fullKey]);

  return {
    data,
    error: snapshot.data === undefined ? snapshot.error : undefined,
    isLoading: active && data === undefined && snapshot.error === undefined,
    isFetching: snapshot.isFetching || (active && snapshot.data === undefined && snapshot.error === undefined),
    isPlaceholder: snapshot.data === undefined && placeholder !== undefined,
    refetch,
  };
}
