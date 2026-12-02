'use client';

import { DropdownField, ActionButton, TextField } from '@/components/aster-controls';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Header } from '@/components/header';
import { KOLCard } from '@/components/kol-card';
import { kolApi } from '@/lib/api/kol';
import { categoriesApi } from '@/lib/api/categories';
import { ApiError } from '@/lib/api/client';
import type { KolSummaryResponse, CategoryResponse, Platform } from '@/lib/api/types';
import { categoryDisplayLabel } from '@/lib/categories/display';
import { platformLabel } from '@/lib/bookings/deliverables';
import { cn } from '@/lib/utils';
import { Search, Loader2, X } from 'lucide-react';
import { PaginationBar } from '@/components/pagination-bar';

const PLATFORMS: Platform[] = ['TIKTOK', 'INSTAGRAM', 'YOUTUBE', 'FACEBOOK'];

const PAGE_SIZE = 24;
/** Sticky header height (64px) plus a little breathing room. */
const HEADER_OFFSET = 80;
/** Only free-text typing waits; chip and sort changes fetch immediately. */
const SEARCH_DEBOUNCE_MS = 300;

const SORT_VALUES = ['featured', 'rating', 'price_asc', 'price_desc', 'followers'] as const;
type SortValue = (typeof SORT_VALUES)[number];

function parseSort(param: string | null): SortValue {
  if (param && (SORT_VALUES as readonly string[]).includes(param)) {
    return param as SortValue;
  }
  return 'featured';
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function DiscoverFallback() {
  return (
    <>
      <Header />
      <main className="min-h-screen bg-surface-soft">
        <div className="flex items-center justify-center py-32">
          <Loader2 className="w-10 h-10 text-pin-red animate-spin" />
        </div>
      </main>
    </>
  );
}

/**
 * Discover — Pinterest search-results page (DESIGN.md §Layout):
 *   • Compact filter-chip strip at the top (no hero, no big banner)
 *   • Masonry pin grid with 8px gutters and mixed aspect ratios
 *   • Inverted chip = active filter
 *
 * Loading model (keeps the switch between categories calm):
 *   • The previous results stay on screen, dimmed, while the next request is in
 *     flight — no empty flash, no layout collapse, no scroll jump.
 *   • Every request aborts the one before it, so rapid chip clicks can never
 *     paint a stale page.
 *   • Skeleton tiles are only used for the very first paint.
 */
function DiscoverPageContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const sort = parseSort(searchParams.get('sort'));

  const [kols, setKols] = useState<KolSummaryResponse[]>([]);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState('');

  // `searchQuery` is the input value; `appliedQuery` is the debounced one that fetches.
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | ''>('');
  const [selectedPlatform, setSelectedPlatform] = useState<Platform | ''>('');
  const [minRating, setMinRating] = useState(0);

  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);

  const resultsRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    categoriesApi.getAll().then(setCategories).catch(() => {});
  }, []);

  // URL → state (homepage category tiles, header search). Only applied when the
  // URL value actually changes, so an unrelated re-render never wipes typing.
  const appliedUrlQuery = useRef<string | null>(null);
  const appliedUrlCategory = useRef<string | null>(null);
  useEffect(() => {
    const urlQuery = searchParams.get('q') ?? '';
    if (appliedUrlQuery.current !== urlQuery) {
      appliedUrlQuery.current = urlQuery;
      setSearchQuery(urlQuery);
      setAppliedQuery(urlQuery.trim());
    }

    const urlCategory = searchParams.get('categoryId') ?? '';
    if (appliedUrlCategory.current !== urlCategory) {
      appliedUrlCategory.current = urlCategory;
      const parsed = parseInt(urlCategory, 10);
      if (!isNaN(parsed)) setSelectedCategoryId(parsed);
    }
  }, [searchParams]);

  // Debounce free-text only — category / platform / sort flip instantly.
  useEffect(() => {
    const next = searchQuery.trim();
    if (next === appliedQuery) return;
    const timer = setTimeout(() => setAppliedQuery(next), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchQuery, appliedQuery]);

  const scrollToResults = useCallback(() => {
    const el = resultsRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - HEADER_OFFSET;
    window.scrollTo({
      top: Math.max(0, top),
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }, []);

  const fetchKols = useCallback(
    async (currentPage = 0, options: { scrollToResults?: boolean } = {}) => {
      // Supersede the in-flight request: last click wins, stale responses are dropped.
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const requestId = ++requestIdRef.current;

      setIsFetching(true);
      setError('');

      try {
        const res = await kolApi.search(
          {
            page: currentPage,
            size: PAGE_SIZE,
            sort,
            ...(appliedQuery && { q: appliedQuery }),
            ...(selectedCategoryId && { categoryIds: [selectedCategoryId as number] }),
            ...(selectedPlatform && { platforms: [selectedPlatform] }),
            ...(minRating > 0 && { minRating }),
          },
          controller.signal,
        );
        if (requestId !== requestIdRef.current) return;

        setKols(res.content);
        setTotalPages(res.totalPages);
        setTotalElements(res.totalElements);
        setPage(currentPage);
        if (options.scrollToResults) scrollToResults();
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        if (err instanceof ApiError && (err.kind === 'aborted' || err.name === 'AbortError')) return;
        setKols([]);
        setError('Không thể tải danh sách KOL. Vui lòng thử lại.');
      } finally {
        if (requestId === requestIdRef.current) {
          setIsFetching(false);
          setIsLoading(false);
        }
      }
    },
    [appliedQuery, selectedCategoryId, selectedPlatform, minRating, sort, scrollToResults],
  );

  // A new query shape (filters, sort, typed text) always restarts at page 1.
  useEffect(() => {
    void fetchKols(0);
  }, [fetchKols]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const isRefreshing = isFetching && kols.length > 0;

  const handlePageChange = useCallback(
    (nextPage: number) => {
      if (nextPage === page) return;
      void fetchKols(nextPage, { scrollToResults: true });
    },
    [fetchKols, page],
  );

  function handleSortChange(next: SortValue) {
    const params = new URLSearchParams(searchParams.toString());
    if (next === 'featured') params.delete('sort');
    else params.set('sort', next);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const hasActiveFilters = !!selectedCategoryId || !!selectedPlatform || minRating > 0;

  function clearFilters() {
    setSelectedCategoryId('');
    setSelectedPlatform('');
    setMinRating(0);
  }

  function resetAll() {
    clearFilters();
    setSearchQuery('');
    setAppliedQuery('');
    const params = new URLSearchParams(searchParams.toString());
    params.delete('q');
    params.delete('categoryId');
    const qs = params.toString();
    appliedUrlQuery.current = '';
    appliedUrlCategory.current = '';
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  return (
    <>
      <Header />
      <main className="min-h-screen bg-surface-soft">
        <div ref={resultsRef} className="mx-auto max-w-[1280px] px-3 sm:px-6 pt-6 scroll-mt-20">
          {/* Inline page search (mobile-first) */}
          <div className="md:hidden mb-4">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-mute pointer-events-none" />
              <TextField
                type="text"
                placeholder="Tìm theo tên, danh mục..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pin-search h-12"
              />
            </div>
          </div>

          {/* Filter-chip strip — horizontally scrollable on mobile */}
          <div className="flex items-center gap-2 overflow-x-auto pb-3 -mx-3 px-3 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {/* Category chip group */}
            <Chip
              active={selectedCategoryId === ''}
              onClick={() => setSelectedCategoryId('')}
            >
              Tất cả
            </Chip>
            {categories.slice(0, 12).map((cat) => (
              <Chip
                key={cat.id}
                active={selectedCategoryId === cat.id}
                onClick={() => setSelectedCategoryId(selectedCategoryId === cat.id ? '' : cat.id)}
              >
                {categoryDisplayLabel(cat)}
              </Chip>
            ))}

            {/* Visual separator */}
            <span className="mx-1 h-6 w-px bg-hairline shrink-0" aria-hidden />

            {/* Platform chip group */}
            {PLATFORMS.map((p) => (
              <Chip
                key={p}
                active={selectedPlatform === p}
                onClick={() => setSelectedPlatform(selectedPlatform === p ? '' : p)}
              >
                {platformLabel[p]}
              </Chip>
            ))}
          </div>

          {/* Result count + sort */}
          <div className="flex items-center justify-between gap-4 pt-4 pb-2 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <h1
                aria-live="polite"
                className="font-display font-bold text-ink text-[20px] lg:text-[22px] tracking-tight"
              >
                {isLoading ? 'Đang tìm…' : (
                  <>
                    <span className="text-pin-red">{totalElements}</span> KOL phù hợp
                    {appliedQuery && <span className="text-mute font-normal text-[16px]"> với "{appliedQuery}"</span>}
                  </>
                )}
              </h1>
              {isRefreshing && (
                <Loader2 className="w-4 h-4 shrink-0 text-mute animate-spin" aria-hidden="true" />
              )}
            </div>

            <div className="flex items-center gap-2">
              {hasActiveFilters && (
                <ActionButton
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 text-sm font-bold text-ink hover:text-pin-red transition-colors"
                >
                  <X className="w-3.5 h-3.5" /> Xóa bộ lọc
                </ActionButton>
              )}
              <DropdownField
                value={sort}
                onValueChange={(value) => handleSortChange(value as SortValue)} aria-label="Sắp xếp KOL"
                className="max-w-full"
              >
                <option value="featured">Nổi bật</option>
                <option value="rating">Đánh giá cao</option>
                <option value="price_asc">Giá thấp → cao</option>
                <option value="price_desc">Giá cao → thấp</option>
                <option value="followers">Nhiều người theo dõi</option>
              </DropdownField>
            </div>
          </div>
        </div>

        {/* Masonry grid */}
        <div className="mx-auto max-w-[1280px] px-3 sm:px-6 pb-16">
          {isLoading ? (
            <DiscoverSkeleton />
          ) : error ? (
            <div className="bg-canvas rounded-md border border-hairline p-12 text-center">
              <p className="text-pin-red text-base font-bold mb-4">{error}</p>
              <ActionButton onClick={() => fetchKols(0)} className="btn-pin-secondary !rounded-full">
                Thử lại
              </ActionButton>
            </div>
          ) : kols.length === 0 ? (
            <div className="bg-canvas rounded-md border border-hairline p-12 text-center">
              <p className="text-ink text-lg font-bold mb-2">Không tìm thấy KOL phù hợp</p>
              <p className="text-mute mb-6">Thử bỏ bớt bộ lọc hoặc đổi từ khóa tìm kiếm</p>
              <ActionButton onClick={resetAll} className="btn-pin-primary !rounded-full">
                Đặt lại tất cả
              </ActionButton>
            </div>
          ) : (
            <div
              aria-busy={isFetching}
              className={cn(
                'transition-opacity duration-150 ease-out motion-reduce:transition-none',
                isRefreshing && 'opacity-60',
              )}
            >
              <div className="pin-masonry">
                {kols.map((kol) => (
                  <KOLCard key={kol.id} kol={kol} />
                ))}
              </div>

              <PaginationBar
                page={page}
                totalPages={totalPages}
                total={totalElements}
                pageSize={PAGE_SIZE}
                onPage={handlePageChange}
                className="mt-12"
              />
            </div>
          )}
        </div>
      </main>
    </>
  );
}

export default function DiscoverPage() {
  return (
    <Suspense fallback={<DiscoverFallback />}>
      <DiscoverPageContent />
    </Suspense>
  );
}

/* ────────────────────────── Chip / Skeleton ────────────────────────── */

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <ActionButton
      onClick={onClick}
      className={`pin-chip shrink-0 ${active ? 'pin-chip-active' : ''}`}
      aria-pressed={active}
    >
      {children}
    </ActionButton>
  );
}

/** First-paint placeholder: same tile shape as KOLCard so nothing shifts on arrival. */
function DiscoverSkeleton() {
  return (
    <div className="pin-masonry" aria-hidden="true">
      {Array.from({ length: 12 }).map((_, i) => (
        <div key={i} className="flex flex-col">
          <div className="aspect-[4/5] rounded-md bg-surface-card motion-safe:animate-pulse" />
          <div className="px-1 pt-2 pb-3 space-y-1.5">
            <div className="h-3.5 w-3/4 rounded bg-surface-card motion-safe:animate-pulse" />
            <div className="h-3 w-1/2 rounded bg-surface-card motion-safe:animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}
