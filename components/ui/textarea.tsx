'use client';

import { AfTextarea, type AfTextareaProps } from '@fangxinyan/aster-ui/core';
import { cn } from '@/lib/utils';

export function Textarea({ className, ...props }: AfTextareaProps) {
  return <AfTextarea className={cn('w-full', className)} {...props} />;
}
