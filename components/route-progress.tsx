'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

const SAFETY_TIMEOUT_MS = 10_000;

/**
 * Thin brand-red progress bar shown between an internal link click and the
 * next pathname commit. Purely presentational: it never intercepts navigation.
 */
export function RouteProgress() {
  const pathname = usePathname();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(false);
  }, [pathname]);

  useEffect(() => {
    if (!loading) return;
    const id = window.setTimeout(() => setLoading(false), SAFETY_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [loading]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.target && anchor.target !== '_self' || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname) return;
      setLoading(true);
    }
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  return <div className="kol-route-progress" data-state={loading ? 'loading' : 'idle'} aria-hidden="true" />;
}
