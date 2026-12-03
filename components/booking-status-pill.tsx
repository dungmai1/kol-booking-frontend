'use client';

import {
  Clock,
  CheckCircle2,
  XCircle,
  Ban,
  Hourglass,
  Package,
  Trophy,
  AlertTriangle,
  ShieldX,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { BookingStatus } from '@/lib/api/types';
import { AfTag } from '@fangxinyan/aster-ui/core';
import { BOOKING_STATUS_LABEL, BOOKING_STATUS_TONE } from '@/lib/bookings/status';

const ICON: Record<BookingStatus, LucideIcon> = {
  PENDING: Clock,
  ACCEPTED: CheckCircle2,
  REJECTED: XCircle,
  CANCELLED: Ban,
  IN_PROGRESS: Hourglass,
  DELIVERED: Package,
  COMPLETED: Trophy,
  DISPUTED: AlertTriangle,
  CANCELLED_BY_ADMIN: ShieldX,
  DELIVERY_REJECTED: XCircle,
};

interface BookingStatusPillProps {
  status: BookingStatus;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function BookingStatusPill({
  status,
  size = 'md',
  className = '',
}: BookingStatusPillProps) {
  const Icon = ICON[status];
  const iconSize = size === 'sm' ? 'w-3 h-3' : size === 'lg' ? 'w-4 h-4' : 'w-3.5 h-3.5';

  return (
    <AfTag
      tone={BOOKING_STATUS_TONE[status]}
      shape="pill"
      size={size === 'sm' ? 'sm' : 'md'}
      icon={<Icon className={iconSize} aria-hidden />}
      className={`whitespace-nowrap font-semibold ${size === 'lg' ? 'kol-tag-lg' : ''} ${className}`}
    >
      {BOOKING_STATUS_LABEL[status]}
    </AfTag>
  );
}
