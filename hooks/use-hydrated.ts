'use client';

import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/**
 * `false` during SSR and the hydration pass, `true` afterwards. Unlike a
 * `useState` + `useEffect` mounted flag it is already `true` on client-side
 * navigations, so per-page chrome (the header) does not flash a placeholder.
 */
export function useHydrated() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}
