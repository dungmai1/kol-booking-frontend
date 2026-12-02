'use client';

import { AfCheckbox } from '@fangxinyan/aster-ui/core';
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
    <div className="space-y-6">
      {activeFilterCount > 0 && (
        <div className="flex justify-end">
          <ActionButton type="button" onClick={onClear} className="text-xs font-bold text-pin-red hover:underline">
            Xóa tất cả ({activeFilterCount})
          </ActionButton>
        </div>
      )}

      <FilterSection title="Danh mục">
        {!categories ? (
          <p className="text-xs text-mute">Đang tải…</p>
        ) : (
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {categories.map((c) => (
              <AfCheckbox
                key={c.id}
                variant="plain"
                label={categoryDisplayLabel(c)}
                checked={filters.categoryIds.includes(c.id)}
                onCheckedChange={() => onChange({ categoryIds: toggle(filters.categoryIds, c.id) })}
              />
            ))}
          </div>
        )}
      </FilterSection>

      <FilterSection title="Nền tảng">
        <div className="space-y-2">
          {PLATFORMS.map((p) => (
            <AfCheckbox
              key={p}
              variant="plain"
              label={platformLabel[p]}
              checked={filters.platforms.includes(p)}
              onCheckedChange={() => onChange({ platforms: toggle(filters.platforms, p) })}
            />
          ))}
        </div>
      </FilterSection>

      <FilterSection title="Khoảng giá (VND)">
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
              {r}★ trở lên
            </ChipButton>
          ))}
        </div>
      </FilterSection>
    </div>
  );
}

function FilterSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-sm font-bold text-ink mb-3">{title}</h3>
      {children}
    </div>
  );
}

export function ChipButton({ active, onClick, children, className = '' }: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <ActionButton
      type="button"
      onClick={onClick}
      className={`pin-chip text-xs ${active ? 'pin-chip-active' : ''} ${className}`}
      aria-pressed={active}
    >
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
      className="pin-input w-full h-10 text-sm"
    />
  );

  return (
    <div className="flex items-center gap-2">
      {field(0, 'Tối thiểu')}
      <span className="text-mute text-sm shrink-0">–</span>
      {field(1, 'Tối đa')}
    </div>
  );
}
