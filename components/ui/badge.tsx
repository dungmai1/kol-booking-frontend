'use client';

import { AfBadge, type AfBadgeProps } from '@fangxinyan/aster-ui/core';
import { cn } from '@/lib/utils';

const variants = {
  default: 'bg-primary text-primary-foreground',
  secondary: 'bg-secondary text-secondary-foreground',
  destructive: 'bg-destructive text-white',
  outline: 'border border-hairline bg-transparent text-ink',
};

export function Badge({ className, variant = 'default', ...props }: AfBadgeProps & { variant?: keyof typeof variants }) {
  return <AfBadge className={cn('rounded-full px-2.5', variants[variant], className)} {...props} />;
}
