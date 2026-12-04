'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import type { Gender, KolSearchParams, Platform } from '@/lib/api/types';
import { prefetchKolSearch, useKolSearchResults } from '@/lib/query/queries';

/**
 * One search model for the KOL list (`/discover`; `/kols` and `/kol-profiles` redirect here).
 *
 * - The URL is the source of truth for filters, sort, page and view, so back/forward and reload land on
 *   the same results, and the cached page renders on the first frame (scroll restores with it).
 * - URL writes go through `history.replaceState`, which Next syncs into `useSearchParams` without an
 *   RSC round trip; a filter click costs one cached-or-fetched API call and nothing else.
 * - Only free text is debounced; chips, ranges, sort and paging apply immediately.
 * - Results keep the previous page on screen while the next one loads. The next page is prefetched
 *   only on demand (`prefetchNextPage`: pager scrolled near / hovered), never on mount.
 */

export type SortValue = NonNullable<KolSearchParams['sort']>;
export type ViewMode = 'grid' | 'table';

export const SORT_OPTIONS: Array<{ value: SortValue; label: string }> = [
  { value: 'featured', label: 'Nổi bật' },
  { value: 'rating', label: 'Đánh giá cao' },
  { value: 'followers', label: 'Nhiều người theo dõi' },
  { value: 'price_asc', label: 'Giá thấp → cao' },
  { value: 'price_desc', label: 'Giá cao → thấp' },
  { value: 'newest', label: 'Mới nhất' },
];

const SORT_VALUES = SORT_OPTIONS.map((o) => o.value);
const PLATFORM_VALUES: Platform[] = ['TIKTOK', 'INSTAGRAM', 'YOUTUBE', 'FACEBOOK'];
const GENDER_VALUES: Gender[] = ['MALE', 'FEMALE', 'OTHER'];

export const SEARCH_DEBOUNCE_MS = 300;

export interface KolFilters {
  q: string;
  categoryIds: number[];
  platforms: Platform[];
  minPrice: number | '';
  maxPrice: number | '';
  minFollower: number | '';
  maxFollower: number | '';
  gender: Gender | '';
  minRating: number;
  sort: SortValue;
}

export const EMPTY_FILTERS: KolFilters = {
  q: '',
  categoryIds: [],
  platforms: [],
  minPrice: '',
  maxPrice: '',
  minFollower: '',
  maxFollower: '',
  gender: '',
  minRating: 0,
  sort: 'featured',
};

function num(value: string | null): number | '' {
  if (value === null || value.trim() === '') return '';
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : '';
}

function list(value: string | null): string[] {
  return value ? value.split(',').map((v) => v.trim()).filter(Boolean) : [];
}

function parse(sp: URLSearchParams) {
  // `categoryId` is the legacy single-category param used by homepage tiles.
  const cats = [...list(sp.get('cat')), ...list(sp.get('categoryId'))]
    .map((v) => parseInt(v, 10))
    .filter((v) => !Number.isNaN(v));
  const sort = sp.get('sort') as SortValue | null;
  const gender = sp.get('gender') as Gender | null;
  const rating = parseInt(sp.get('rating') ?? '', 10);
  const page = parseInt(sp.get('page') ?? '', 10);

  const filters: KolFilters = {
    q: sp.get('q') ?? '',
    categoryIds: [...new Set(cats)],
    platforms: list(sp.get('pf')).map((p) => p.toUpperCase() as Platform).filter((p) => PLATFORM_VALUES.includes(p)),
    minPrice: num(sp.get('minPrice')),
    maxPrice: num(sp.get('maxPrice')),
    minFollower: num(sp.get('minF')),
    maxFollower: num(sp.get('maxF')),
    gender: gender && GENDER_VALUES.includes(gender) ? gender : '',
    minRating: rating >= 1 && rating <= 5 ? rating : 0,
    sort: sort && SORT_VALUES.includes(sort) ? sort : 'featured',
  };
  return {
    filters,
    page: page >= 1 ? page - 1 : 0,
    view: (sp.get('view') === 'table' ? 'table' : 'grid') as ViewMode,
  };
}

function serialize(filters: KolFilters, page: number, view: ViewMode, base: URLSearchParams): string {
  const sp = new URLSearchParams(base.toString());
  for (const key of ['q', 'cat', 'categoryId', 'pf', 'minPrice', 'maxPrice', 'minF', 'maxF', 'gender', 'rating', 'sort', 'page', 'view']) {
    sp.delete(key);
  }
  const q = filters.q.trim();
  if (q) sp.set('q', q);
  if (filters.categoryIds.length) sp.set('cat', filters.categoryIds.join(','));
  if (filters.platforms.length) sp.set('pf', filters.platforms.join(','));
  if (filters.minPrice !== '') sp.set('minPrice', String(filters.minPrice));
  if (filters.maxPrice !== '') sp.set('maxPrice', String(filters.maxPrice));
  if (filters.minFollower !== '') sp.set('minF', String(filters.minFollower));
  if (filters.maxFollower !== '') sp.set('maxF', String(filters.maxFollower));
  if (filters.gender) sp.set('gender', filters.gender);
  if (filters.minRating > 0) sp.set('rating', String(filters.minRating));
  if (filters.sort !== 'featured') sp.set('sort', filters.sort);
  if (page > 0) sp.set('page', String(page + 1));
  if (view === 'table') sp.set('view', 'table');
  return sp.toString();
}

export function toSearchParams(filters: KolFilters, page: number, size: number): KolSearchParams {
  const p: KolSearchParams = { page, size, sort: filters.sort };
  const q = filters.q.trim();
  if (q) p.q = q;
  if (filters.categoryIds.length) p.categoryIds = filters.categoryIds;
  if (filters.platforms.length) p.platforms = filters.platforms;
  if (filters.minPrice !== '') p.minPrice = filters.minPrice;
  if (filters.maxPrice !== '') p.maxPrice = filters.maxPrice;
  if (filters.minFollower !== '') p.minFollower = filters.minFollower;
  if (filters.maxFollower !== '') p.maxFollower = filters.maxFollower;
  if (filters.gender) p.gender = filters.gender;
  if (filters.minRating > 0) p.minRating = filters.minRating;
  return p;
}

export function countActiveFilters(f: KolFilters): number {
  return (
    f.categoryIds.length +
    f.platforms.length +
    (f.minPrice !== '' || f.maxPrice !== '' ? 1 : 0) +
    (f.minFollower !== '' || f.maxFollower !== '' ? 1 : 0) +
    (f.gender ? 1 : 0) +
    (f.minRating > 0 ? 1 : 0)
  );
}

export function useKolSearch({ pageSize }: { pageSize: number }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { filters, page, view } = useMemo(() => parse(searchParams), [searchParams]);

  const write = useCallback(
    (nextFilters: KolFilters, nextPage: number, nextView: ViewMode) => {
      const qs = serialize(nextFilters, nextPage, nextView, new URLSearchParams(window.location.search));
      window.history.replaceState(null, '', qs ? `${pathname}?${qs}` : pathname);
    },
    [pathname],
  );

  // Free-text input is local and debounced into the URL.
  const [queryInput, setQueryInputState] = useState(filters.q);
  const lastUrlQuery = useRef(filters.q);
  useEffect(() => {
    // External URL change (header search, back/forward) wins over the local draft.
    if (filters.q !== lastUrlQuery.current) {
      lastUrlQuery.current = filters.q;
      setQueryInputState(filters.q);
    }
  }, [filters.q]);

  const latest = useRef({ filters, page, view });
  latest.current = { filters, page, view };

  useEffect(() => {
    const next = queryInput.trim();
    if (next === filters.q.trim()) return;
    const timer = setTimeout(() => {
      lastUrlQuery.current = next;
      write({ ...latest.current.filters, q: next }, 0, latest.current.view);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [queryInput, filters.q, write]);

  const setFilters = useCallback(
    (patch: Partial<KolFilters>) => write({ ...latest.current.filters, ...patch }, 0, latest.current.view),
    [write],
  );
  const setPage = useCallback(
    (nextPage: number) => write(latest.current.filters, nextPage, latest.current.view),
    [write],
  );
  const setView = useCallback(
    (nextView: ViewMode) => write(latest.current.filters, latest.current.page, nextView),
    [write],
  );
  const reset = useCallback(() => {
    lastUrlQuery.current = '';
    setQueryInputState('');
    write(EMPTY_FILTERS, 0, latest.current.view);
  }, [write]);
  const clearFilters = useCallback(
    () => write({ ...EMPTY_FILTERS, q: latest.current.filters.q, sort: latest.current.filters.sort }, 0, latest.current.view),
    [write],
  );

  const params = useMemo(() => toSearchParams(filters, page, pageSize), [filters, page, pageSize]);
  const results = useKolSearchResults(params);

  // Warm the next page when the user is about to need it (the page calls this when the pager comes
  // near the viewport or is hovered/focused), so paging is a cache hit without fetching page 2 for
  // everyone who opens /discover. Cached/in-flight keys make repeated calls free.
  const totalPages = results.data?.totalPages ?? 0;
  const canPrefetchNext = !results.isPlaceholder && !!results.data && page + 1 < totalPages;
  const prefetchNextPage = useCallback(() => {
    if (canPrefetchNext) prefetchKolSearch({ ...params, page: page + 1 });
  }, [canPrefetchNext, params, page]);

  return {
    filters,
    page,
    view,
    queryInput,
    setQueryInput: setQueryInputState,
    setFilters,
    setPage,
    setView,
    reset,
    clearFilters,
    activeFilterCount: countActiveFilters(filters),
    results,
    prefetchNextPage,
  };
}
