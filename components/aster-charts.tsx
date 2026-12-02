'use client';

import { AfMeterBar } from '@fangxinyan/aster-ui/core';
import { AfLineChart } from '@fangxinyan/aster-ui/ui-pro';

export type ChartPoint = { label: string; value: number };
const formatCount = (value: number) => value.toLocaleString('vi-VN');

export function TrendChart({ points, label, color = 'var(--primary)', format = formatCount, formatAxis, height = 260, area = true }: {
  points: ChartPoint[];
  label: string;
  color?: string;
  format?: (value: number) => string;
  formatAxis?: (value: number) => string;
  height?: number;
  area?: boolean;
}) {
  return <AfLineChart
    labels={points.map((point) => point.label)}
    series={[{ name: label, values: points.map((point) => point.value), color }]}
    format={format}
    formatAxis={formatAxis}
    height={height}
    label={label}
    curve="smooth"
    area={area}
    showLegend={false}
  />;
}

export function PeriodBars({ points, label, color = 'var(--primary)', format = formatCount, height = 220 }: {
  points: ChartPoint[];
  label: string;
  color?: string;
  format?: (value: number) => string;
  height?: number;
}) {
  const max = Math.max(1, ...points.map(({ value }) => value));
  return (
    <ul aria-label={label} style={{ maxHeight: height }} className="space-y-3 overflow-y-auto pr-2">
      {points.map((point, index) => (
        <li key={index} className="space-y-1">
          <div className="flex justify-between gap-3 text-xs text-mute">
            <span>{point.label}</span>
            <span className="font-semibold tabular-nums text-ink">{format(point.value)}</span>
          </div>
          <AfMeterBar label={point.label} total={max} segments={[{ key: 'value', ...point, color }]} />
        </li>
      ))}
    </ul>
  );
}

export function StatusBreakdown({ items, label }: {
  items: { key: string; name: string; value: number; color: string }[];
  label: string;
}) {
  return <AfMeterBar
    size="md"
    showLegend
    label={label}
    segments={items.map((item) => ({ ...item, label: item.name }))}
    formatValue={(value, percentage) => `${formatCount(value)} (${percentage}%)`}
  />;
}
