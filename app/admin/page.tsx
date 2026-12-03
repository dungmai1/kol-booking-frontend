'use client';

import { ActionButton } from '@/components/aster-controls';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Users,
  UserCheck,
  Building2,
  Briefcase,
  Wallet,
  Activity,
  TrendingUp,
  TrendingDown,
  AlertCircle,
  ArrowUpRight,
  Star,
  Trophy,
  Lock,
  Clock,
  RotateCcw,
  Ban,
  Download,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AfAvatar, AfDateRangePicker, AfSegmented, afMessage as toast } from '@fangxinyan/aster-ui/core';
import { EmptyState } from '@/components/page-state';
import { PeriodBars, TrendChart } from '@/components/aster-charts';
type DateRange = { from: Date; to: Date };

import { adminApi } from '@/lib/api/admin';
import { ApiError, resolveMediaUrl } from '@/lib/api/client';
import type {
  AdminStatsOverview,
  AdminRevenueStats,
  AdminBookingStats,
  AdminTopKol,
  AdminEscrowMetrics,
  StatsGranularity,
} from '@/lib/api/types';

import { AfBreadcrumb } from '@fangxinyan/aster-ui/core';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { MarketplaceTable } from '@/components/aster-table';


// ─── Helpers ───────────────────────────────────────────────────────────────────

const vnd = (n: number) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(n ?? 0);

const compactVnd = (n: number) => {
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n ?? 0);
};

const compactNumber = (n: number) =>
  new Intl.NumberFormat('vi-VN', { notation: 'compact' }).format(n ?? 0);

// Backend expects ISO 8601 Instant (e.g. "2026-06-10T00:00:00Z"), not date-only.
const toIsoDateTime = (d: Date, endOfDay = false): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const time = endOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z';
  return `${y}-${m}-${day}${time}`;
};

const fmtDateLabel = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

const fmtTime = (d: Date) =>
  d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

// Fill missing periods for day/month/year granularity so charts always show a continuous series.
function fillPeriodRange<T extends { period: string }>(
  rows: T[],
  from: string | undefined,
  to: string | undefined,
  gran: StatsGranularity,
  defaults: Omit<T, 'period'>,
): T[] {
  const sliceLen = gran === 'day' ? 10 : gran === 'month' ? 7 : 4;
  const startKey = (from ? from.slice(0, sliceLen) : rows[0]?.period?.slice(0, sliceLen)) ?? '';
  const endKey = (to ? to.slice(0, sliceLen) : rows[rows.length - 1]?.period?.slice(0, sliceLen)) ?? startKey;
  if (!startKey || !endKey) return rows;
  const map = new Map(rows.map((r) => [r.period.slice(0, sliceLen), r]));
  const result: T[] = [];
  if (gran === 'day') {
    const cur = new Date(startKey + 'T00:00:00Z');
    const end = new Date(endKey + 'T00:00:00Z');
    while (cur <= end) {
      const key = cur.toISOString().slice(0, 10);
      result.push(map.get(key) ?? ({ period: key, ...defaults } as T));
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
  } else if (gran === 'month') {
    let [y, m] = startKey.split('-').map(Number);
    const [ey, em] = endKey.split('-').map(Number);
    while (y < ey || (y === ey && m <= em)) {
      const key = `${y}-${String(m).padStart(2, '0')}`;
      result.push(map.get(key) ?? ({ period: key, ...defaults } as T));
      if (m === 12) { y++; m = 1; } else { m++; }
    }
  } else {
    let y = parseInt(startKey.slice(0, 4), 10);
    const ey = parseInt(endKey.slice(0, 4), 10);
    if (!isNaN(y) && !isNaN(ey)) {
      while (y <= ey) {
        const key = String(y);
        result.push(map.get(key) ?? ({ period: key, ...defaults } as T));
        y++;
      }
    }
  }
  return result;
}

function fmtPeriodLabel(period: string, gran: StatsGranularity): string {
  if (!period) return '';
  if (gran === 'year') return period.slice(0, 4);
  if (gran === 'month') {
    const parts = period.split('-');
    if (parts.length < 2) return period;
    return `T${Number(parts[1])}/${parts[0].slice(-2)}`;
  }
  // day: "YYYY-MM-DD" → "DD/MM"
  const parts = period.split('-');
  if (parts.length < 3) return period;
  return `${parts[2]}/${parts[1]}`;
}

type Preset = '30d' | '90d' | '1y' | 'custom';
type ChartType = 'bar' | 'line' | 'area';

const CHART_TYPE_OPTIONS: { t: ChartType; label: string }[] = [
  { t: 'bar',      label: 'Cột'   },
  { t: 'line',     label: 'Đường' },
  { t: 'area',     label: 'Vùng'  },
];

function computePresetRange(preset: Exclude<Preset, 'custom'>): {
  from: string;
  to: string;
} {
  const to = new Date();
  const from = new Date();
  if (preset === '30d') from.setDate(to.getDate() - 30);
  else if (preset === '90d') from.setDate(to.getDate() - 90);
  else if (preset === '1y') from.setFullYear(to.getFullYear() - 1);
  return { from: toIsoDateTime(from), to: toIsoDateTime(to, true) };
}

function deltaInfo(curr: number, prev?: number) {
  if (prev === undefined || prev === null) return null;
  if (prev === 0) {
    if (curr === 0) return { pct: 0, dir: 'flat' as const };
    return { pct: 100, dir: 'up' as const };
  }
  const pct = ((curr - prev) / Math.abs(prev)) * 100;
  return {
    pct: Math.abs(pct),
    dir: pct > 0.5 ? ('up' as const) : pct < -0.5 ? ('down' as const) : ('flat' as const),
  };
}

// ─── Page ──────────────────────────────────────────────────────────────────────

export default function AdminDashboardPage() {
  const [preset, setPreset] = useState<Preset>('30d');
  const [customRange, setCustomRange] = useState<DateRange | undefined>();

  const range = useMemo<{ from?: string; to?: string }>(() => {
    if (preset === 'custom') {
      return {
        from: customRange?.from ? toIsoDateTime(customRange.from) : undefined,
        to: customRange?.to ? toIsoDateTime(customRange.to, true) : undefined,
      };
    }
    return computePresetRange(preset);
  }, [preset, customRange]);

  const [overview, setOverview] = useState<AdminStatsOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [revenue, setRevenue] = useState<AdminRevenueStats[] | null>(null);
  const [revenueLoading, setRevenueLoading] = useState(true);
  const [revenueError, setRevenueError] = useState<string | null>(null);

  const [bookings, setBookings] = useState<AdminBookingStats[] | null>(null);
  const [bookingsLoading, setBookingsLoading] = useState(true);
  const [bookingsError, setBookingsError] = useState<string | null>(null);

  const [topKols, setTopKols] = useState<AdminTopKol[] | null>(null);
  const [topKolsLoading, setTopKolsLoading] = useState(true);
  const [topKolsError, setTopKolsError] = useState<string | null>(null);

  const [escrow, setEscrow] = useState<AdminEscrowMetrics | null>(null);
  const [escrowLoading, setEscrowLoading] = useState(true);
  const [escrowError, setEscrowError] = useState<string | null>(null);

  const [chartMetric, setChartMetric] = useState<'fee' | 'count'>('fee');
  const [activeChartType, setActiveChartType] = useState<ChartType>('bar');
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [granularity, setGranularity] = useState<StatsGranularity>('day');

  // Preset selection — always update preset + granularity in the same React batch
  // so that fetchAll only fires once with the correct granularity (avoids a spurious
  // fetch with the old granularity when the preset changes).
  function handlePresetSelect(p: Exclude<Preset, 'custom'>) {
    setPreset(p);
    if (p === '30d' || p === '90d') setGranularity('day');
    else if (p === '1y') setGranularity('month');
  }

  const fetchAll = useCallback(async () => {
    setLastUpdated(new Date());
    const params = { from: range.from, to: range.to };

    setOverviewLoading(true);
    setOverviewError(null);
    adminApi
      .getStatsOverview(params)
      .then((data) => setOverview(data))
      .catch((e: unknown) => {
        const msg = e instanceof ApiError ? e.message : 'Không tải được tổng quan';
        setOverviewError(msg);
        toast.error(msg);
      })
      .finally(() => setOverviewLoading(false));

    setRevenueLoading(true);
    setRevenueError(null);
    adminApi
      .getRevenueStats({ ...params, granularity })
      .then((data) => setRevenue(data))
      .catch((e: unknown) => {
        const msg = e instanceof ApiError ? e.message : 'Không tải được doanh thu';
        setRevenueError(msg);
      })
      .finally(() => setRevenueLoading(false));

    setBookingsLoading(true);
    setBookingsError(null);
    adminApi
      .getBookingStats({ ...params, granularity })
      .then((data) => setBookings(data))
      .catch((e: unknown) => {
        const msg = e instanceof ApiError ? e.message : 'Không tải được booking';
        setBookingsError(msg);
      })
      .finally(() => setBookingsLoading(false));

    setTopKolsLoading(true);
    setTopKolsError(null);
    adminApi
      .getTopKols({ ...params, limit: 10 })
      .then((data) => setTopKols(data))
      .catch((e: unknown) => {
        const msg = e instanceof ApiError ? e.message : 'Không tải được Top KOL';
        setTopKolsError(msg);
      })
      .finally(() => setTopKolsLoading(false));

    setEscrowLoading(true);
    setEscrowError(null);
    adminApi
      .getEscrowMetrics(params)
      .then((data) => setEscrow(data))
      .catch((e: unknown) => {
        const msg = e instanceof ApiError ? e.message : 'Không tải được chỉ số escrow';
        setEscrowError(msg);
      })
      .finally(() => setEscrowLoading(false));
  }, [range.from, range.to, granularity]);

  useEffect(() => {
    if (preset === 'custom' && (!range.from || !range.to)) return;
    fetchAll();
  }, [fetchAll, preset, range.from, range.to]);

  // Auto-refresh every 60 s, matching the reference dashboard pattern
  useEffect(() => {
    const id = setInterval(fetchAll, 60_000);
    return () => clearInterval(id);
  }, [fetchAll]);

  // ─── KPI definitions ────────────────────────────────────────────────────────

  type KpiKey = 'totalUsers' | 'totalKols' | 'totalBrands' | 'totalBookings' | 'totalRevenue' | 'activeBookings';
  const KPIS: Array<{
    key: KpiKey;
    label: string;
    icon: LucideIcon;
    iconBg: string;
    iconColor: string;
    formatter: (v: number) => string;
  }> = [
    { key: 'totalUsers',     label: 'Tổng người dùng',    icon: Users,     iconBg: 'bg-surface-card', iconColor: 'text-ink',      formatter: compactNumber },
    { key: 'totalKols',      label: 'KOL',                icon: UserCheck, iconBg: 'bg-pin-red/10',   iconColor: 'text-pin-red',  formatter: compactNumber },
    { key: 'totalBrands',    label: 'Brand',              icon: Building2, iconBg: 'bg-surface-card', iconColor: 'text-ink',      formatter: compactNumber },
    { key: 'totalBookings',  label: 'Tổng booking',       icon: Briefcase, iconBg: 'bg-surface-card', iconColor: 'text-ink',      formatter: compactNumber },
    { key: 'totalRevenue',   label: 'Doanh thu',          icon: Wallet,    iconBg: 'bg-pin-red/10',   iconColor: 'text-pin-red',  formatter: vnd },
    { key: 'activeBookings', label: 'Booking đang chạy',  icon: Activity,  iconBg: 'bg-success-pale', iconColor: 'text-success-deep', formatter: compactNumber },
  ];

  const revenueData = useMemo(() => {
    const rows = revenue ?? [];
    const detected: StatsGranularity = rows.length > 0
      ? (rows[0].period.length <= 4 ? 'year' : rows[0].period.length <= 7 ? 'month' : 'day')
      : granularity;
    // Daily: skip zero-fill — only show days with actual data so the chart stays clean.
    // Monthly/yearly: fill gaps so the continuous timeline looks natural (12 months, few years).
    const filled = detected === 'day'
      ? rows
      : fillPeriodRange(rows, range.from, range.to, detected, { fee: 0 } as Omit<AdminRevenueStats, 'period'>);
    // Client-side year aggregation when user selects 'year' but backend returned monthly data.
    if (granularity === 'year' && detected === 'month') {
      const ymap = new Map<string, number>();
      filled.forEach((r) => { const y = r.period.slice(0, 4); ymap.set(y, (ymap.get(y) ?? 0) + r.fee); });
      return Array.from(ymap.entries()).map(([period, fee]) => ({ period, fee }));
    }
    return filled.map((r) => ({ period: fmtPeriodLabel(r.period, detected), fee: Number(r.fee) }));
  }, [revenue, range.from, range.to, granularity]);

  const bookingData = useMemo(() => {
    const rows = bookings ?? [];
    const detected: StatsGranularity = rows.length > 0
      ? (rows[0].period.length <= 4 ? 'year' : rows[0].period.length <= 7 ? 'month' : 'day')
      : granularity;
    // Daily: skip zero-fill — sparse bar chart is cleaner than a sea of invisible zero bars.
    // Monthly/yearly: fill gaps for a continuous timeline.
    const filled = detected === 'day'
      ? rows
      : fillPeriodRange(rows, range.from, range.to, detected, { count: 0, total: 0 } as Omit<AdminBookingStats, 'period'>);
    if (granularity === 'year' && detected === 'month') {
      const ymap = new Map<string, number>();
      filled.forEach((r) => { const y = r.period.slice(0, 4); ymap.set(y, (ymap.get(y) ?? 0) + r.count); });
      return Array.from(ymap.entries()).map(([period, count]) => ({ period, count }));
    }
    return filled.map((r) => ({ period: fmtPeriodLabel(r.period, detected), count: Number(r.count) }));
  }, [bookings, range.from, range.to, granularity]);

  const revenuePeriodTotal = useMemo(
    () => revenueData.reduce((s, r) => s + r.fee, 0),
    [revenueData],
  );

  const bookingPeriodTotal = useMemo(
    () => bookingData.reduce((s, r) => s + r.count, 0),
    [bookingData],
  );

  // Trim leading + trailing zero-value periods so bars don't crowd one side of the chart.
  // Keeps 1 zero-padding period on each side of non-zero data for visual context.
  const revenueChartData = useMemo(() => {
    let first = revenueData.findIndex((r) => r.fee > 0);
    let last = [...revenueData].reverse().findIndex((r) => r.fee > 0);
    if (first === -1) return revenueData; // all zeros → let empty-state handle it
    last = revenueData.length - 1 - last;
    return revenueData.slice(Math.max(0, first - 1), Math.min(revenueData.length, last + 2));
  }, [revenueData]);

  const bookingChartData = useMemo(() => {
    let first = bookingData.findIndex((r) => r.count > 0);
    let last = [...bookingData].reverse().findIndex((r) => r.count > 0);
    if (first === -1) return bookingData;
    last = bookingData.length - 1 - last;
    return bookingData.slice(Math.max(0, first - 1), Math.min(bookingData.length, last + 2));
  }, [bookingData]);

  // Effective display granularity — reflects what the chart actually shows, not what the user requested.
  // 'year' is always honoured (client-side aggregation). For day/month, detect from backend response.
  const displayGranularity = useMemo((): StatsGranularity => {
    if (granularity === 'year') return 'year';
    const rows = chartMetric === 'fee' ? (revenue ?? []) : (bookings ?? []);
    if (!rows.length) return granularity;
    const plen = rows[0].period.length;
    return plen <= 4 ? 'year' : plen <= 7 ? 'month' : 'day';
  }, [granularity, chartMetric, revenue, bookings]);

  // ─── Derived ────────────────────────────────────────────────────────────────

  const currentRangeLabel = useMemo(
    () =>
      preset === 'custom' && range.from && range.to
        ? `${fmtDateLabel(range.from)} → ${fmtDateLabel(range.to)}`
        : preset === '30d' ? '30 ngày qua'
        : preset === '90d' ? '90 ngày qua'
        : preset === '1y'  ? '1 năm qua'
        : 'Chọn khoảng ngày',
    [preset, range.from, range.to],
  );

  const isLoading =
    overviewLoading || revenueLoading || bookingsLoading || topKolsLoading || escrowLoading;

  function exportStatsCsv() {
    const slug = currentRangeLabel.replace(/[\s→/]+/g, '-');
    const csv = [
      `Phí nền tảng - ${currentRangeLabel}`,
      'Kỳ,Phí nền tảng (VND)',
      ...revenueData.map((r) => `${r.period},${r.fee}`),
      '',
      `Số booking - ${currentRangeLabel}`,
      'Kỳ,Số booking',
      ...bookingData.map((r) => `${r.period},${r.count}`),
    ].join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `stats-${slug}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function exportTopKolCsv() {
    if (!topKols?.length) return;
    const slug = currentRangeLabel.replace(/[\s→/]+/g, '-');
    const header = 'Rank,Ten KOL,ID,Thu nhap KOL (VND),So booking,Danh gia';
    const rows = topKols
      .slice(0, 10)
      .map((k, i) =>
        `${i + 1},"${k.displayName.replace(/"/g, '""')}",${k.id},${k.kolNet},${k.bookingCount},${k.avgRating.toFixed(1)}`,
      );
    const csv = [`Top KOL - ${currentRangeLabel}`, header, ...rows].join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `top-kol-${slug}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  // ─── Render ─────────────────────────────────────────────────────────────────

  const pendingKol = overview?.pendingKolApprovals ?? 0;
  const pendingBrand = overview?.pendingBrandApprovals ?? 0;

  return (
    <div className="space-y-8">
      {/* Breadcrumb */}
      <AfBreadcrumb aria-label="Đường dẫn" separator="chevron" items={[
        { label: <Link href="/">Trang chủ</Link>, asChild: true },
        { label: <Link href="/admin">Quản trị</Link>, asChild: true },
        { label: 'Tổng quan' },
      ]} />

      {/* ── Hero: title + global time controls ─────────────────────────────── */}
      <header className="relative overflow-hidden rounded-[28px] bg-surface-dark text-on-dark px-6 py-7 sm:px-8 sm:py-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-pin-red/40 blur-3xl"
        />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-red">Bảng điều khiển</p>
            <h2 className="mt-2 font-display font-extrabold text-[30px] sm:text-[34px] leading-[1.1] tracking-tight">
              Tổng quan nền tảng
            </h2>
            <p className="mt-2 text-sm text-on-dark/70">
              Theo dõi tăng trưởng người dùng, doanh thu và hiệu suất KOL —{' '}
              <span className="font-semibold text-on-dark">{currentRangeLabel}</span>.
            </p>
          </div>
          <div className="flex flex-col items-start gap-3 lg:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-full bg-on-dark/10 p-1" role="group" aria-label="Khoảng thời gian">
                {(['30d', '90d', '1y'] as const).map((p) => (
                  <ActionButton
                    key={p}
                    type="button"
                    aria-pressed={preset === p}
                    onClick={() => handlePresetSelect(p)}
                    className={`h-8 rounded-full px-3.5 text-sm font-semibold transition-colors ${
                      preset === p ? 'bg-canvas text-ink shadow-sm' : 'text-on-dark/80 hover:text-on-dark'
                    }`}
                  >
                    {p === '30d' ? '30 ngày' : p === '90d' ? '90 ngày' : '1 năm'}
                  </ActionButton>
                ))}
              </div>
              <div className="kol-admin-range">
                <AfDateRangePicker
                  value={customRange ? { start: customRange.from, end: customRange.to, compare: false } : undefined}
                  max={new Date()}
                  presets={[]}
                  onChange={({ start, end }) => {
                    setCustomRange({ from: start, to: end });
                    setPreset('custom');
                  }}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {lastUpdated && (
                <span className="mr-1 text-xs text-on-dark/60">
                  Cập nhật lúc <span className="font-semibold text-on-dark tabular-nums">{fmtTime(lastUpdated)}</span>
                </span>
              )}
              <ActionButton
                type="button"
                onClick={exportStatsCsv}
                disabled={revenueLoading || bookingsLoading}
                className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold text-on-dark shadow-[inset_0_0_0_1px_rgb(255_255_255/0.2)] transition-colors hover:bg-on-dark/10 disabled:opacity-40"
              >
                <Download className="size-3.5" /> Export CSV
              </ActionButton>
              <ActionButton
                type="button"
                onClick={fetchAll}
                disabled={isLoading}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-pin-red px-4 text-sm font-semibold text-on-dark transition-colors hover:bg-pin-red-pressed disabled:opacity-60"
              >
                <RotateCcw className={`size-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                Làm mới
              </ActionButton>
            </div>
          </div>
        </div>
      </header>

      {/* ── KPI cards ──────────────────────────────────────────────────────── */}
      <section
        className="kol-stagger grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4"
        aria-label="Chỉ số tổng quan"
      >
        {KPIS.map((kpi) => {
          const value = overview ? overview[kpi.key] : 0;
          const prev = overview?.previousMonth?.[kpi.key];
          const delta = deltaInfo(value, prev);
          const featured = kpi.key === 'totalRevenue';
          return (
            <div
              key={kpi.key}
              className={`kol-lift relative flex flex-col justify-between rounded-2xl p-4 sm:p-5 ${
                featured
                  ? 'bg-pin-red text-on-dark col-span-2 lg:col-span-1'
                  : 'bg-canvas shadow-[inset_0_0_0_1px_var(--hairline-soft)]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`grid size-10 shrink-0 place-items-center rounded-xl ${
                    featured ? 'bg-on-dark/15 text-on-dark' : `${kpi.iconBg} ${kpi.iconColor}`
                  }`}
                >
                  <kpi.icon className="size-5" />
                </span>
                {delta && !overviewLoading && !overviewError && (
                  <span
                    className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                      featured
                        ? 'bg-on-dark/15 text-on-dark'
                        : delta.dir === 'up'
                          ? 'bg-success-pale text-success-deep'
                          : delta.dir === 'down'
                            ? 'bg-pin-red/10 text-pin-red'
                            : 'bg-surface-card text-mute'
                    }`}
                    title="So với tháng trước"
                  >
                    {delta.dir === 'up' ? <TrendingUp className="size-3" /> : delta.dir === 'down' ? <TrendingDown className="size-3" /> : null}
                    {delta.pct.toFixed(0)}%
                  </span>
                )}
              </div>
              <div className="mt-5">
                <p className={`text-xs font-semibold ${featured ? 'text-on-dark/80' : 'text-mute'}`}>{kpi.label}</p>
                <div className="mt-1 font-display text-[22px] sm:text-[24px] font-extrabold leading-tight tracking-tight tabular-nums break-all">
                  {overviewLoading ? (
                    <Skeleton className="h-7 w-20" />
                  ) : overviewError ? (
                    <span className="text-sm inline-flex items-center gap-1">
                      <AlertCircle className="size-3.5" /> Lỗi
                    </span>
                  ) : (
                    kpi.formatter(value)
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* ── Operational highlights: actionable queues ──────────────────────── */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4" aria-label="Cảnh báo vận hành">
        {[
          { href: '/admin/kols/review', label: 'KOL chờ duyệt', count: pendingKol, icon: UserCheck },
          { href: '/admin/brands/review', label: 'Brand chờ duyệt', count: pendingBrand, icon: Building2 },
        ].map((q) => (
          <Link
            key={q.href}
            href={q.href}
            className="kol-lift group flex items-center gap-4 rounded-2xl bg-canvas p-4 sm:p-5 shadow-[inset_0_0_0_1px_var(--hairline-soft)]"
          >
            <span
              className={`grid size-12 shrink-0 place-items-center rounded-2xl ${
                q.count > 0 ? 'bg-pin-red/10 text-pin-red' : 'bg-surface-card text-mute'
              }`}
            >
              <q.icon className="size-6" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-mute">{q.label}</p>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="font-display text-2xl font-extrabold text-ink tabular-nums">
                  {overviewLoading ? <Skeleton className="h-7 w-12" /> : compactNumber(q.count)}
                </span>
                <span className="text-xs text-mute">hồ sơ PENDING_REVIEW</span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-ink transition-colors group-hover:text-pin-red">
              <span className="hidden sm:inline">{q.count > 0 ? 'Duyệt ngay' : 'Xem'}</span>
              <ArrowUpRight className="size-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </span>
          </Link>
        ))}
      </section>

      {/* ── Biểu đồ thống kê ───────────────────────────────────────────────── */}
      <section aria-label="Biểu đồ thống kê" className="rounded-3xl bg-canvas shadow-[inset_0_0_0_1px_var(--hairline-soft)] overflow-hidden">
        <div className="flex flex-col gap-4 px-5 pt-5 sm:px-6 sm:pt-6 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h3 className="font-display text-lg font-bold text-ink">Biểu đồ thống kê</h3>
            <p className="mt-1 text-sm text-mute">
              {currentRangeLabel} · {displayGranularity === 'day' ? 'theo ngày' : displayGranularity === 'month' ? 'theo tháng' : 'theo năm'}
            </p>
            <p className="mt-3 font-display text-[28px] font-extrabold leading-none tracking-tight text-ink tabular-nums">
              {chartMetric === 'fee' ? vnd(revenuePeriodTotal) : `${compactNumber(bookingPeriodTotal)} booking`}
            </p>
            <p className="mt-1 text-xs font-semibold text-mute">Tổng kỳ · {chartMetric === 'fee' ? 'Phí nền tảng' : 'Số booking'}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AfSegmented
              size="md"
              aria-label="Chỉ số"
              value={chartMetric}
              onChange={(m) => setChartMetric(m as typeof chartMetric)}
              options={[
                { value: 'fee', label: 'Phí nền tảng' },
                { value: 'count', label: 'Số booking' },
              ]}
            />
            <AfSegmented
              size="md"
              aria-label="Độ chi tiết"
              value={granularity}
              onChange={(g) => setGranularity(g as StatsGranularity)}
              options={[
                { value: 'day', label: 'Ngày' },
                { value: 'month', label: 'Tháng' },
                { value: 'year', label: 'Năm' },
              ]}
            />
            <AfSegmented
              size="md"
              aria-label="Kiểu biểu đồ"
              value={activeChartType}
              onChange={(t) => setActiveChartType(t as ChartType)}
              options={CHART_TYPE_OPTIONS.map(({ t, label }) => ({ value: t, label }))}
            />
          </div>
        </div>

        <div className="px-3 pt-4 pb-4 sm:px-4">
          {(() => {
            const isFee = chartMetric === 'fee';
            const points = isFee
              ? revenueChartData.map((row) => ({ label: row.period, value: row.fee }))
              : bookingChartData.map((row) => ({ label: row.period, value: row.count }));
            const chartTotal = isFee ? revenuePeriodTotal : bookingPeriodTotal;
            const chartLoading = isFee ? revenueLoading : bookingsLoading;
            const chartError = isFee ? revenueError : bookingsError;
            const label = isFee ? 'Phí nền tảng' : 'Số booking';
            const color = isFee ? 'var(--primary)' : 'var(--ink)';
            const format = isFee ? vnd : (value: number) => value.toLocaleString('vi-VN');

            if (chartLoading) return <Skeleton className="h-[360px] w-full rounded-xl" />;
            if (chartError) return <ChartErrorState message={chartError} onRetry={fetchAll} />;
            if (!points.length || chartTotal === 0) return <ChartEmptyState />;

            return activeChartType === 'bar'
              ? <PeriodBars points={points} label={label} color={color} format={format} height={360} />
              : <TrendChart points={points} label={label} color={color} format={format}
                  formatAxis={isFee ? compactVnd : compactNumber} area={activeChartType === 'area'} height={360} />;
          })()}
        </div>
      </section>

      {/* ── Escrow / financial-risk metrics ────────────────────────────────── */}
      <section aria-label="Chỉ số tài chính rủi ro">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-ink">Rủi ro tài chính</h3>
          <span className="text-xs text-mute">{currentRangeLabel}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 overflow-hidden rounded-3xl bg-canvas shadow-[inset_0_0_0_1px_var(--hairline-soft)] divide-y sm:divide-y-0 divide-hairline-soft">
          {[
            {
              label: 'Tiền đang escrow', icon: Lock, tone: 'text-accent-purple bg-accent-purple/10',
              value: vnd(escrow?.totalEscrowHeld ?? 0), hint: 'Tổng balance_held của Brand', w: 'w-28',
            },
            {
              label: 'Chờ nghiệm thu', icon: Clock, tone: 'text-pin-red bg-pin-red/10',
              value: compactNumber(escrow?.bookingsPendingApproval ?? 0), hint: 'Đang ở DELIVERED (snapshot)', w: 'w-16',
            },
            {
              label: 'Tỷ lệ từ chối', icon: Ban, tone: 'text-charcoal bg-surface-card',
              value: `${((escrow?.refundRate ?? 0) * 100).toFixed(1)}%`,
              hint: escrow
                ? `${escrow.rejectedDeliveries} từ chối / ${escrow.completedBookings + escrow.rejectedDeliveries} hoàn tất`
                : 'DELIVERY_REJECTED / hoàn tất',
              w: 'w-20',
            },
            {
              label: 'Đã hoàn tiền', icon: RotateCcw, tone: 'text-success-deep bg-success-pale',
              value: vnd(escrow?.totalRefunded ?? 0), hint: 'REFUND transactions trong range', w: 'w-28',
            },
          ].map((m, i) => (
            <div
              key={m.label}
              className={`p-5 sm:p-6 ${i % 2 === 1 ? 'sm:border-l sm:border-hairline-soft' : ''} ${i >= 2 ? 'sm:border-t xl:border-t-0' : ''} ${i === 2 ? 'xl:border-l xl:border-hairline-soft' : ''}`}
            >
              <div className="flex items-center gap-2.5">
                <span className={`grid size-8 place-items-center rounded-full ${m.tone}`}>
                  <m.icon className="size-4" />
                </span>
                <span className="text-sm font-semibold text-mute">{m.label}</span>
              </div>
              <div className="mt-4 font-display text-2xl font-extrabold leading-none tracking-tight text-ink tabular-nums">
                {escrowLoading ? (
                  <Skeleton className={`h-7 ${m.w}`} />
                ) : escrowError ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-pin-red">
                    <AlertCircle className="size-3.5" /> Lỗi
                  </span>
                ) : (
                  m.value
                )}
              </div>
              <div className="mt-2 text-xs text-mute">{m.hint}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Top 10 KOL ─────────────────────────────────────────────────────── */}
      <section className="rounded-3xl bg-canvas shadow-[inset_0_0_0_1px_var(--hairline-soft)] overflow-hidden">
        <div className="flex flex-col gap-3 px-5 pt-5 pb-4 sm:flex-row sm:items-start sm:justify-between sm:px-6 sm:pt-6">
          <div>
            <h3 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
              <span className="grid size-8 place-items-center rounded-full bg-pin-red/10 text-pin-red">
                <Trophy className="size-4" />
              </span>
              Top 10 KOL
            </h3>
            <p className="mt-1 text-sm text-mute">Xếp hạng theo tổng thu nhập trong khoảng thời gian đã chọn.</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ActionButton
              type="button"
              onClick={exportTopKolCsv}
              disabled={topKolsLoading || !topKols?.length}
              variant="secondary"
              size="md"
            >
              <Download className="size-3.5" /> CSV
            </ActionButton>
            <Button asChild variant="ghost" className="h-8 px-2 text-mute hover:text-pin-red">
              <Link href="/admin/kols/review" className="inline-flex items-center gap-1 text-sm font-semibold">
                Quản lý KOL <ArrowUpRight className="size-4" />
              </Link>
            </Button>
          </div>
        </div>
        <div className="px-2 pb-3 sm:px-3">
          {topKolsLoading ? (
            <div className="space-y-3 px-3 py-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-4">
                  <Skeleton className="h-9 w-9 rounded-full" />
                  <Skeleton className="h-4 flex-1 max-w-[220px]" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </div>
          ) : topKolsError ? (
            <ChartErrorState message={topKolsError} onRetry={fetchAll} />
          ) : !topKols || topKols.length === 0 ? (
            <EmptyState
              className="!shadow-none"
              icon={<Trophy className="size-6" aria-hidden="true" />}
              title="Chưa có dữ liệu Top KOL"
              description="Xếp hạng sẽ xuất hiện khi có booking hoàn tất trong khoảng thời gian này."
            />
          ) : (
            <div className="overflow-x-auto">
              <MarketplaceTable
                label="Top 10 KOL"
                headers={[
                  { title: "#", width: 56 },
                  { title: "KOL" },
                  { title: "Thu nhập KOL", align: 'right' },
                  { title: "Booking", align: 'right' },
                  { title: "Đánh giá" },
                ]}
                rows={topKols.slice(0, 10).map((kol, idx) => {
                  const rank = idx + 1;
                  const avatarUrl = (kol as AdminTopKol & { avatarUrl?: string | null }).avatarUrl ?? null;
                  const trimmedName = kol.displayName?.trim() ?? '';
                  const avatarInitials = trimmedName.slice(0, 2).toUpperCase();
                  const hasId = typeof kol.id === 'number' && kol.id > 0;
                  return {
                    id: kol.id ?? `idx-${idx}`,
                    cells: [
                      <>
                        <RankBadge rank={rank} />
                      </>,
                      <>
                        <div className="flex items-center gap-3">
                          <AfAvatar name={trimmedName || 'KOL'} src={resolveMediaUrl(avatarUrl)} initials={avatarInitials || '—'} size={36} color="var(--ink)" className="ring-1 ring-hairline" />
                          <div className="min-w-0">
                            <div className="text-ink font-semibold text-sm truncate">
                              {trimmedName || <span className="text-mute italic">Chưa có tên</span>}
                            </div>
                            {hasId && <div className="text-mute text-xs">ID #{kol.id}</div>}
                          </div>
                        </div>
                      </>,
                      <div className="text-right text-ink font-semibold tabular-nums">
                        {vnd(kol.kolNet)}
                      </div>,
                      <div className="text-right text-ink tabular-nums">
                        {compactNumber(kol.bookingCount)}
                      </div>,
                      <>
                        <StarRating value={kol.avgRating} />
                      </>,
                    ],
                  };
                })}
              />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function ChartErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <EmptyState
      className="!shadow-none"
      icon={<AlertCircle className="size-6" aria-hidden="true" />}
      title={message}
      action={onRetry ? (
        <ActionButton type="button" onClick={onRetry} variant="secondary" size="md">
          <RotateCcw className="size-3.5" /> Thử lại
        </ActionButton>
      ) : undefined}
    />
  );
}

function ChartEmptyState() {
  return (
    <EmptyState
      className="!shadow-none"
      icon={<Activity className="size-6" aria-hidden="true" />}
      title="Chưa có dữ liệu"
      description="Không có giao dịch nào trong khoảng thời gian này."
    />
  );
}

function RankBadge({ rank }: { rank: number }) {
  const palette =
    rank === 1
      ? 'bg-pin-red text-on-dark'
      : rank === 2
        ? 'bg-ink text-on-dark'
        : rank === 3
          ? 'bg-charcoal/80 text-on-dark'
          : 'bg-surface-card text-ink';
  return (
    <span
      className={`inline-grid place-items-center w-8 h-8 rounded-full text-xs font-bold tabular-nums ${palette}`}
    >
      {rank}
    </span>
  );
}

function StarRating({ value }: { value: number }) {
  const v = Math.max(0, Math.min(5, value ?? 0));
  return (
    <div className="inline-flex items-center gap-1">
      <div className="relative inline-flex">
        <div className="flex text-hairline">
          {Array.from({ length: 5 }).map((_, i) => (
            <Star key={i} className="w-4 h-4" fill="currentColor" />
          ))}
        </div>
        <div
          className="absolute inset-y-0 left-0 overflow-hidden flex text-pin-red"
          style={{ width: `${(v / 5) * 100}%` }}
          aria-hidden
        >
          {Array.from({ length: 5 }).map((_, i) => (
            <Star key={i} className="w-4 h-4" fill="currentColor" />
          ))}
        </div>
      </div>
      <span className="text-mute text-xs font-semibold tabular-nums">
        {v.toFixed(1)}
      </span>
    </div>
  );
}
