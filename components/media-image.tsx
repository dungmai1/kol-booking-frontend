'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { resolveMediaUrl } from '@/lib/api/client';
import { cn } from '@/lib/utils';

type MediaImageProps = {
  src?: string | null;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  fallback?: ReactNode;
};

export function MediaImage({ src, ...props }: MediaImageProps) {
  const url = resolveMediaUrl(src?.trim());
  // A different URL should get a fresh load attempt, even after a failure.
  return <ImageWithFallback key={url} src={url} {...props} />;
}

/**
 * Photos fade in once decoded instead of painting top-to-bottom (`.kol-img`).
 * Images already in cache are marked loaded on attach, so they never blink.
 */
function ImageWithFallback({ src, fallback = null, className, ...props }: MediaImageProps) {
  const [failed, setFailed] = useState(false);
  // 'cached': ready on attach, shown as-is. 'fresh': arrived later, fades in.
  const [loaded, setLoaded] = useState<'cached' | 'fresh' | null>(null);
  const attach = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth > 0) setLoaded('cached');
  }, []);
  if (!src || failed) return fallback;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...props}
      ref={attach}
      src={src}
      decoding="async"
      data-loaded={loaded ?? undefined}
      className={cn('kol-img', className)}
      onLoad={() => setLoaded((prev) => prev ?? 'fresh')}
      onError={() => setFailed(true)}
    />
  );
}
