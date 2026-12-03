'use client';

import { AfTag, type AfTagProps } from '@fangxinyan/aster-ui/core';
import { cn } from '@/lib/utils';

/** Legacy shadcn-style variants mapped onto Aster tag tones. */
const tones = {
  default: 'accent',
  secondary: 'neutral',
  destructive: 'danger',
  outline: 'neutral',
} as const;

type BadgeProps = Omit<AfTagProps, 'tone' | 'variant'> & {
  variant?: keyof typeof tones;
  tone?: AfTagProps['tone'];
};

export function Badge({ className, variant = 'default', tone, shape = 'pill', ...props }: BadgeProps) {
  return <AfTag tone={tone ?? tones[variant]} shape={shape} className={cn('font-semibold', className)} {...props} />;
}
