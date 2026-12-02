'use client';

import { AfInput, type AfInputProps } from '@fangxinyan/aster-ui/core';
import { cn } from '@/lib/utils';

export function Input({ className, size, ...props }: Omit<AfInputProps, 'size'> & { size?: AfInputProps['size'] | number }) {
  return <AfInput size={typeof size === 'string' ? size : 'lg'} className={cn('w-full min-w-0', className)} {...props} />;
}
