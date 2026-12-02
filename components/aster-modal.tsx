'use client';

import { AfModal } from '@fangxinyan/aster-ui/core';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Full-content modal for marketplace layouts with image, media, or custom headers. */
export function MarketplaceModal({ label, labelledBy, onClose, className, children }: {
  label?: string;
  labelledBy?: string;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <AfModal
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      aria-label={label}
      aria-labelledby={labelledBy}
      className={cn('w-[calc(100%_-_2rem)] rounded-lg border-0 bg-transparent shadow-none', className)}
      bodyClassName="min-h-0"
      padding={0}
    >
      {children}
    </AfModal>
  );
}
