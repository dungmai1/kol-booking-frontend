'use client';

import { useState, type ReactNode } from 'react';
import { resolveMediaUrl } from '@/lib/api/client';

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

function ImageWithFallback({ src, fallback = null, ...props }: MediaImageProps) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return fallback;

  // eslint-disable-next-line @next/next/no-img-element
  return <img {...props} src={src} onError={() => setFailed(true)} />;
}
