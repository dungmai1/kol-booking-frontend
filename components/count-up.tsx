'use client';

import { AfNumberTicker } from '@fangxinyan/aster-ui/motion';

const CURRENCY: Intl.NumberFormatOptions = { style: 'currency', currency: 'VND', maximumFractionDigits: 0 };
const INTEGER: Intl.NumberFormatOptions = { maximumFractionDigits: 0 };

/**
 * Aster odometer for KPI figures: rolls in when first visible and when the value
 * changes; symbols and separators stay still. Honors reduced motion (Aster).
 */
export function CountUp({ value, currency = false, className }: {
  value: number;
  currency?: boolean;
  className?: string;
}) {
  return (
    <AfNumberTicker
      value={value}
      locale="vi-VN"
      format={currency ? CURRENCY : INTEGER}
      duration={800}
      className={className}
    />
  );
}
