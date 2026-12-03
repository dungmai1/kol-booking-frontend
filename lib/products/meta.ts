import type { Platform, ProductStatus, ApplicationStatus, TopApplicantsBy } from '@/lib/api/types';

export const PLATFORM_LABEL: Record<Platform, string> = {
  TIKTOK: 'TikTok',
  INSTAGRAM: 'Instagram',
  YOUTUBE: 'YouTube',
  FACEBOOK: 'Facebook',
};

export const PLATFORM_OPTIONS: Platform[] = ['TIKTOK', 'INSTAGRAM', 'YOUTUBE', 'FACEBOOK'];

export const PRODUCT_STATUS_LABEL: Record<ProductStatus, string> = {
  OPEN: 'Đang tuyển',
  CLOSED: 'Đã đóng',
};

export type StatusTone = 'neutral' | 'accent' | 'info' | 'success' | 'warning' | 'danger';

/** Aster tag tone per product status. */
export const PRODUCT_STATUS_TONE: Record<ProductStatus, StatusTone> = {
  OPEN: 'success',
  CLOSED: 'neutral',
};

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
  PENDING: 'Chờ duyệt',
  SHORTLISTED: 'Chờ duyệt',
  COUNTER_OFFERED: 'Đang thương lượng',
  ACCEPTED: 'Đã duyệt',
  REJECTED: 'Đã từ chối',
  WITHDRAWN: 'Đã rút',
  BOOKING_CANCELLED: 'Đặt lịch bị hủy',
};

/** Aster tag tone per application status. */
export const APPLICATION_STATUS_TONE: Record<ApplicationStatus, StatusTone> = {
  PENDING: 'warning',
  SHORTLISTED: 'warning',
  COUNTER_OFFERED: 'info',
  ACCEPTED: 'success',
  REJECTED: 'danger',
  WITHDRAWN: 'neutral',
  BOOKING_CANCELLED: 'neutral',
};

export const TOP_BY_OPTIONS: { value: TopApplicantsBy; label: string }[] = [
  { value: 'rating', label: 'Đánh giá cao nhất' },
  { value: 'reviews', label: 'Nhiều nhận xét nhất' },
  { value: 'followers', label: 'Nhiều người theo dõi nhất' },
];

export const vnd = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

/** Compact follower count: 12.3K, 1.2M. */
export function formatFollowers(n: number | null | undefined): string {
  const v = n ?? 0;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(v % 1_000_000 === 0 ? 0 : 1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(v % 1_000 === 0 ? 0 : 1)}K`;
  return String(v);
}

/** dd/MM/yyyy from an ISO date / datetime string. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function parseDateOnlyLocal(value: string): Date | null {
  const datePart = value.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (!match) return null;
  const [, y, m, d] = match;
  const year = Number(y);
  const month = Number(m) - 1;
  const day = Number(d);
  const parsed = new Date(year, month, day);
  return parsed.getFullYear() === year && parsed.getMonth() === month && parsed.getDate() === day
    ? parsed
    : null;
}

function startOfLocalDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

/** Days left until a deadline (null when no deadline). Negative when past. */
export function daysUntil(deadline: string | null | undefined, now = new Date()): number | null {
  if (!deadline) return null;
  const hasDateOnlyPrefix = /^\d{4}-\d{2}-\d{2}/.test(deadline);
  const dateOnly = hasDateOnlyPrefix ? parseDateOnlyLocal(deadline) : null;
  if (hasDateOnlyPrefix && !dateOnly) return null;
  const parsed = dateOnly ?? new Date(deadline);
  const end = startOfLocalDay(parsed).getTime();
  if (Number.isNaN(end)) return null;
  const today = startOfLocalDay(now).getTime();
  return Math.round((end - today) / 86_400_000);
}

export function isProductDeadlineExpired(
  deadline: string | null | undefined,
  now = new Date(),
): boolean {
  const left = daysUntil(deadline, now);
  return left != null && left < 0;
}

interface ProductApplicationAvailability {
  status: ProductStatus;
  deadline: string | null | undefined;
}

export function isProductAcceptingApplications(
  product: ProductApplicationAvailability,
  now = new Date(),
): boolean {
  return product.status === 'OPEN' && !isProductDeadlineExpired(product.deadline, now);
}
