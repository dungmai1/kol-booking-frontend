'use client';

import { AfTag } from '@fangxinyan/aster-ui/core';
import { Check, RotateCcw, Star } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActionButton, TextField } from '@/components/aster-controls';
import type { CategoryResponse, Gender, Platform } from '@/lib/api/types';
import { platformLabel } from '@/lib/bookings/deliverables';
import { categoryDisplayLabel } from '@/lib/categories/display';
import { formatPriceDigits, handlePriceInputChange } from '@/lib/currency-input';
import type { KolFilters } from '@/hooks/use-kol-search';

const PLATFORMS: Platform[] = ['TIKTOK', 'INSTAGRAM', 'YOUTUBE', 'FACEBOOK'];
const GENDERS: Array<{ value: Gender; label: string }> = [
  { value: 'MALE', label: 'Nam' },
  { value: 'FEMALE', label: 'Nữ' },
  { value: 'OTHER', label: 'Khác' },
];
/** Range inputs commit after a pause so each keystroke is not a search. */
const RANGE_DEBOUNCE_MS = 400;

/** Advanced KOL filters (formerly the `/kols` sidebar). Every change applies immediately. */
export function KolFilterPanel({
  filters,
  categories,
  activeFilterCount,
  onChange,
  onClear,
}: {
  filters: KolFilters;
  categories: CategoryResponse[] | undefined;
  activeFilterCount: number;
  onChange: (patch: Partial<KolFilters>) => void;
  onClear: () => void;
}) {
  function toggle<T>(values: T[], value: T): T[] {
    return values.includes(value) ? values.filter((v) => v !== value) : [...values, value];
  }

  return (
    <div className="divide-y divide-hairline-soft">
      {activeFilterCount > 0 && (
        <div className="flex items-center justify-between gap-3 pb-4">
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
            <span className="grid place-items-center min-w-6 h-6 px-1.5 rounded-full bg-pin-red text-on-dark text-xs font-bold tabular-nums">
              {activeFilterCount}
            </span>
            bộ lọc đang áp dụng
          </span>
          <ActionButton type="button" onClick={onClear} variant="ghost" size="sm" className="!text-pin-red">
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Xóa tất cả
          </ActionButton>
        </div>
      )}

      <FilterSection title="Danh mục" count={filters.categoryIds.length}>
        {!categories ? (
          <div className="flex flex-wrap gap-2" aria-hidden="true">
            {[72, 96, 84, 64, 108, 76].map((w) => (
              <span key={w} className="h-9 rounded-full bg-surface-card kol-shimmer" style={{ width: w }} />
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Danh mục">
            {categories.map((c) => (
              <ChipButton
                key={c.id}
                check
                active={filters.categoryIds.includes(c.id)}
                onClick={() => onChange({ categoryIds: toggle(filters.categoryIds, c.id) })}
              >
                {categoryDisplayLabel(c)}
              </ChipButton>
            ))}
          </div>
        )}
      </FilterSection>

      <FilterSection title="Nền tảng" count={filters.platforms.length}>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Nền tảng">
          {PLATFORMS.map((p) => {
            const active = filters.platforms.includes(p);
            return (
              <ActionButton
                key={p}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ platforms: toggle(filters.platforms, p) })}
                className={`flex h-11 items-center justify-between gap-2 rounded-xl px-3.5 text-sm font-semibold transition-[background-color,box-shadow,color] duration-150 ${
                  active
                    ? 'bg-pin-red/5 text-pin-red shadow-[inset_0_0_0_1.5px_var(--brand-red-action)]'
                    : 'bg-canvas text-ink shadow-[inset_0_0_0_1px_var(--hairline)] hover:shadow-[inset_0_0_0_1px_var(--stone)]'
                }`}
              >
                {platformLabel[p]}
                <span
                  aria-hidden="true"
                  className={`grid size-5 place-items-center rounded-full transition-colors ${active ? 'bg-pin-red text-on-dark' : 'bg-surface-card text-transparent'}`}
                >
                  <Check className="size-3" strokeWidth={3} />
                </span>
              </ActionButton>
            );
          })}
        </div>
      </FilterSection>

      <FilterSection title="Khoảng giá" hint="VND">
        <RangeRow
          currency
          min={filters.minPrice}
          max={filters.maxPrice}
          onCommit={(minPrice, maxPrice) => onChange({ minPrice, maxPrice })}
        />
      </FilterSection>

      <FilterSection title="Số người theo dõi">
        <RangeRow
          min={filters.minFollower}
          max={filters.maxFollower}
          onCommit={(minFollower, maxFollower) => onChange({ minFollower, maxFollower })}
        />
      </FilterSection>

      <FilterSection title="Giới tính">
        <div className="flex flex-wrap gap-2">
          <ChipButton active={filters.gender === ''} onClick={() => onChange({ gender: '' })}>Tất cả</ChipButton>
          {GENDERS.map((g) => (
            <ChipButton
              key={g.value}
              active={filters.gender === g.value}
              onClick={() => onChange({ gender: filters.gender === g.value ? '' : g.value })}
            >
              {g.label}
            </ChipButton>
          ))}
        </div>
      </FilterSection>

      <FilterSection title="Đánh giá tối thiểu">
        <div className="flex flex-wrap gap-2">
          <ChipButton active={filters.minRating === 0} onClick={() => onChange({ minRating: 0 })}>Tất cả</ChipButton>
          {[5, 4, 3, 2, 1].map((r) => (
            <ChipButton
              key={r}
              active={filters.minRating === r}
              onClick={() => onChange({ minRating: filters.minRating === r ? 0 : r })}
            >
              <Star className="size-3.5 fill-current" aria-hidden="true" />
              {r === 5 ? '5' : `${r}+`}
              <span className="sr-only">{r === 5 ? 'sao' : 'sao trở lên'}</span>
            </ChipButton>
          ))}
        </div>
      </FilterSection>
    </div>
  );
}

function FilterSection({ title, hint, count = 0, children }: {
  title: string;
  hint?: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section className="py-5 first:pt-0 last:pb-0">
      <div className="mb-3 flex items-center gap-2">
        <h3 className="text-[15px] font-bold text-ink">{title}</h3>
        {hint && <span className="text-xs font-medium text-mute">{hint}</span>}
        {count > 0 && (
          <AfTag tone="accent" shape="pill" size="sm" className="ml-auto font-bold tabular-nums">
            {count} đã chọn
          </AfTag>
        )}
      </div>
      {children}
    </section>
  );
}

export function ChipButton({ active, onClick, children, check = false, className = '' }: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  /** Multi-select chip: shows a check mark while selected. */
  check?: boolean;
  className?: string;
}) {
  return (
    <ActionButton
      type="button"
      onClick={onClick}
      className={`kol-chip ${className}`}
      data-active={active || undefined}
      aria-pressed={active}
    >
      {check && active && <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />}
      {children}
    </ActionButton>
  );
}

function RangeRow({ min, max, onCommit, currency = false }: {
  min: number | '';
  max: number | '';
  onCommit: (min: number | '', max: number | '') => void;
  currency?: boolean;
}) {
  const [draft, setDraft] = useState<[number | '', number | '']>([min, max]);
  const committed = useRef<[number | '', number | '']>([min, max]);

  // Follow external changes (clear all, back/forward).
  useEffect(() => {
    committed.current = [min, max];
    setDraft([min, max]);
  }, [min, max]);

  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  useEffect(() => {
    if (draft[0] === committed.current[0] && draft[1] === committed.current[1]) return;
    const timer = setTimeout(() => {
      committed.current = draft;
      commitRef.current(draft[0], draft[1]);
    }, RANGE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft]);

  function display(value: number | ''): string | number {
    if (value === '') return '';
    return currency ? formatPriceDigits(String(value)) : value;
  }

  function parseValue(raw: string): number | '' {
    if (raw === '') return '';
    if (currency) {
      const digits = handlePriceInputChange(raw);
      return digits === '' ? '' : Number(digits);
    }
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : '';
  }

  const field = (index: 0 | 1, placeholder: string) => (
    <TextField
      type={currency ? 'text' : 'number'}
      inputMode="numeric"
      min={currency ? undefined : 0}
      placeholder={placeholder}
      aria-label={placeholder}
      value={display(draft[index])}
      onChange={(e) => {
        const value = parseValue(e.target.value);
        setDraft((d) => (index === 0 ? [value, d[1]] : [d[0], value]));
      }}
      className="kol-range-input"
    />
  );

  return (
    <div className="flex items-end gap-2">
      <label className="flex-1 min-w-0">
        <span className="mb-1.5 block text-xs font-semibold text-mute">Từ</span>
        {field(0, 'Tối thiểu')}
      </label>
      <span className="pb-3 text-mute shrink-0" aria-hidden="true">–</span>
      <label className="flex-1 min-w-0">
        <span className="mb-1.5 block text-xs font-semibold text-mute">Đến</span>
        {field(1, 'Tối đa')}
      </label>
    </div>
  );
}
