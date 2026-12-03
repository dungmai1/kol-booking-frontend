import { AfTag } from '@fangxinyan/aster-ui/core';
import type { ProductStatus, ApplicationStatus } from '@/lib/api/types';
import {
  PRODUCT_STATUS_LABEL,
  PRODUCT_STATUS_TONE,
  APPLICATION_STATUS_LABEL,
  APPLICATION_STATUS_TONE,
} from '@/lib/products/meta';

export function ProductStatusPill({ status, className = '' }: { status: ProductStatus; className?: string }) {
  return (
    <AfTag tone={PRODUCT_STATUS_TONE[status]} shape="pill" size="sm" dot className={`font-semibold ${className}`}>
      {PRODUCT_STATUS_LABEL[status]}
    </AfTag>
  );
}

export function ApplicationStatusPill({
  status,
  className = '',
}: {
  status: ApplicationStatus;
  className?: string;
}) {
  return (
    <AfTag tone={APPLICATION_STATUS_TONE[status]} shape="pill" size="sm" dot className={`font-semibold ${className}`}>
      {APPLICATION_STATUS_LABEL[status]}
    </AfTag>
  );
}
