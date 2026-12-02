'use client';

import { AfPagination } from '@fangxinyan/aster-ui/core';
import { cn } from '@/lib/utils';

const numberFormat = new Intl.NumberFormat('vi-VN');

/**
 * Adapter over Aster `AfPagination` (affectUI-compatible contract).
 *
 * The API speaks 0-based page indexes, AfPagination speaks 1-based ones — the
 * conversion lives here and nowhere else (DESIGN.md §3).
 *
 * `total` turns on the affectUI range summary (`1–20 / 1.284`). Aster's own
 * default renders `1–20 of 1,284`, so the string is supplied by `showTotal`
 * to keep the UI in Vietnamese.
 */
export function PaginationBar({
  page,
  totalPages,
  total,
  pageSize,
  onPage,
  className,
  label = 'Phân trang',
}: {
  /** 0-based page index, as the API returns it. */
  page: number;
  totalPages: number;
  /** Total row count; when known, the visible range is shown before the pager. */
  total?: number;
  /** Rows per page. Derived from `total`/`totalPages` when omitted. */
  pageSize?: number;
  onPage: (page: number) => void;
  className?: string;
  label?: string;
}) {
  if (totalPages <= 1) return null;

  const knownTotal = total !== undefined && total > 0 ? total : undefined;
  const effectivePageSize =
    pageSize ?? (knownTotal ? Math.max(1, Math.ceil(knownTotal / totalPages)) : undefined);

  return (
    <AfPagination
      aria-label={label}
      className={cn(
        'mt-10 flex-wrap gap-y-3',
        knownTotal ? 'justify-center sm:justify-between' : 'justify-center',
        className,
      )}
      page={page + 1}
      totalPages={totalPages}
      total={knownTotal}
      pageSize={effectivePageSize}
      showTotal={
        knownTotal
          ? (count, [start, end]) =>
              `${numberFormat.format(start)}–${numberFormat.format(end)} / ${numberFormat.format(count)}`
          : undefined
      }
      onPageChange={(next) => onPage(next - 1)}
    />
  );
}
