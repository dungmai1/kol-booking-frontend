import { AfSkeleton, type AfSkeletonProps } from '@fangxinyan/aster-ui/core';
import { cn } from '@/lib/utils';

export function Skeleton({ className, ...props }: AfSkeletonProps) {
  return <AfSkeleton className={cn('block rounded-md', className)} {...props} />;
}
