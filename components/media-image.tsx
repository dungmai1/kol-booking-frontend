'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { resolveMediaUrl } from '@/lib/api/client';
import { resizedSrcSet } from '@/lib/media/image-src';
import { cn } from '@/lib/utils';

type MediaImageProps = {
  src?: string | null;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  /** Matches the slot the photo fills, so the browser picks the right width from the `srcset`. */
  sizes?: string;
  /** The LCP image of the route: eager and high fetch priority. */
  priority?: boolean;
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
 *
 * Resizing happens only for hosts `/api/img` serves; any other URL keeps a plain `src`, and a
 * failed variant falls back to the original inside the route, so the photo still appears.
 */
function ImageWithFallback({ src, fallback = null, className, sizes, priority, ...props }: MediaImageProps) {
  const [failed, setFailed] = useState(false);
  // 'cached': ready on attach, shown as-is. 'fresh': arrived later, fades in.
  const [loaded, setLoaded] = useState<'cached' | 'fresh' | null>(null);
  const attach = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth > 0) setLoaded('cached');
  }, []);
  if (!src || failed) return fallback;

  const srcSet = resizedSrcSet(src);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...props}
      ref={attach}
      src={src}
      srcSet={srcSet}
      sizes={srcSet ? (sizes ?? '100vw') : undefined}
      loading={priority ? 'eager' : props.loading}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      data-loaded={loaded ?? undefined}
      className={cn('kol-img', className)}
      onLoad={() => setLoaded((prev) => prev ?? 'fresh')}
      onError={() => setFailed(true)}
    />
  );
}
