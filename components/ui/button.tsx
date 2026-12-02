'use client';

import { AfButton, type AfButtonProps } from '@fangxinyan/aster-ui/core';
import { cn } from '@/lib/utils';

type ButtonProps = Omit<AfButtonProps, 'variant' | 'size'> & {
  variant?: 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link';
  size?: 'default' | 'sm' | 'lg' | 'icon' | 'icon-sm' | 'icon-lg';
};

/** Historical button variants backed by Aster; use AfButton for new compositions. */
export function Button({ className, variant = 'default', size, iconOnly, ...props }: ButtonProps) {
  const asterVariant = variant === 'default' ? 'accent' : variant;
  return <AfButton
    {...props}
    type={props.type ?? 'submit'}
    data-slot="button"
    variant={asterVariant}
    size={size === 'lg' || size === 'icon-lg' ? 'lg' : size === 'sm' || size === 'icon-sm' ? 'sm' : 'md'}
    iconOnly={iconOnly ?? size?.startsWith('icon')}
    className={cn(asterVariant === 'accent' && 'kol-action', className)}
  />;
}
