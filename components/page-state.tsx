'use client';

import { AfEmptyState, AfSpinner } from '@fangxinyan/aster-ui/core';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Branded page-level loader. The spinner waits 150ms before showing so fast
 * responses never flash a loading state.
 */
export function PageLoader({ label = 'Đang tải…', fullScreen = false, className }: {
  label?: string;
  fullScreen?: boolean;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex flex-col items-center justify-center gap-3 text-pin-red',
        fullScreen ? 'min-h-screen bg-surface-soft p-4' : 'py-32',
        className,
      )}
    >
      <AfSpinner size={32} delay={150} />
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Aster empty state framed as a marketplace card. */
export function EmptyState({ icon, title, description, action, className }: {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <AfEmptyState
      variant="framed"
      icon={icon ?? null}
      title={title}
      description={description}
      action={action}
      className={cn('kol-empty bg-canvas', className)}
    />
  );
}
