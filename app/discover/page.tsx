'use client';

import { AfButton, AfDrawer, AfSpinner } from '@fangxinyan/aster-ui/core';
import dynamic from 'next/dynamic';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Search, SearchX, SlidersHorizontal, X } from 'lucide-react';
import { ActionButton, DropdownField, TextField } from '@/components/aster-controls';
import { Header } from '@/components/header';
import { KOLCard } from '@/components/kol-card';
import { ChipButton, KolFilterPanel } from '@/components/kol-filter-panel';
import { PaginationBar } from '@/components/pagination-bar';
import { useAuth } from '@/contexts/AuthContext';
import { SORT_OPTIONS, useKolSearch, type SortValue } from '@/hooks/use-kol-search';
import type { KolSummaryResponse, Platform } from '@/lib/api/types';
import { platformLabel } from '@/lib/bookings/deliverables';
import { categoryDisplayLabel } from '@/lib/categories/display';
import { useCategories } from '@/lib/query/queries';
import { cn } from '@/lib/utils';
import { EmptyState } from '@/components/page-state';

// Only needed after a user action: kept out of the route's first-load JS.
const KolResultsTable = dynamic(() => import('@/components/kol-results-table').then((m) => m.KolResultsTable), {
  ssr: false,
  loading: () => <div className="h-64 rounded-md bg-surface-card kol-shimmer" />,
});
const KOLDetailModal = dynamic(() => import('@/components/kol-detail-modal').then((m) => m.KOLDetailModal), {
  ssr: false,
});

const PLATFORMS: Platform[] = ['TIKTOK', 'INSTAGRAM', 'YOUTUBE', 'FACEBOOK'];
const PAGE_SIZE = 24;
/** Sticky header height (64px) plus a little breathing room. */
const HEADER_OFFSET = 80;
/** Cards in the first visible row(s) load their photo eagerly. */
const EAGER_CARDS = 6;

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function DiscoverFallback() {
  return (
    <>
      <Header />
      <main className="min-h-screen bg-surface-soft">
        <div className="mx-auto max-w-[1280px] px-3 sm:px-6 pt-6 pb-16">
          <DiscoverSkeleton />
        </div>
      </main>
    </>
  );
}

/**
 * Discover — the single KOL list (`/kols` and `/kol-profiles` redirect here).
 *
 *   • Quick chip strip (category / platform) + "Bộ lọc" drawer for price, followers, gender, rating.
 *   • Grid (pin cards) or table view; filters, sort, page and view live in the URL.
 *
 * Loading model:
 *   • Results come from the client cache: a revisit, back/forward or an already-seen page paints
 *     immediately and revalidates behind.
 *   • While a new query loads, the previous results stay on screen, dimmed — no empty flash, no
 *     layout collapse. Skeleton tiles are only used when there is nothing at all to show.
 *   • Paging is a numbered pager (page lives in the URL), not infinite scroll. The next page is
 *     prefetched only once the pager is within 300px of the viewport (or hovered/focused), so
 *     opening /discover costs one search request and paging is still usually a cache hit.
 */
function DiscoverPageContent() {
  const { user, isAuthenticated } = useAuth();
  const canFavorite = isAuthenticated && user?.role === 'BRAND';

  const search = useKolSearch({ pageSize: PAGE_SIZE });
  const { filters, page, view, results } = search;
  const categories = useCategories();

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedKol, setSelectedKol] = useState<KolSummaryResponse | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const pagerRef = useRef<HTMLDivElement>(null);
  const { prefetchNextPage } = search;

  useEffect(() => {
    const el = pagerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) prefetchNextPage();
      },
      { rootMargin: '0px 0px 300px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [prefetchNextPage, view, results.data]);

  const data = results.data;
  const kols = data?.content ?? [];
  const totalElements = data?.totalElements ?? 0;
  const totalPages = data?.totalPages ?? 0;
  const isRefreshing = results.isFetching && !!data;
  const isStaleView = results.isPlaceholder;

  const scrollToResults = useCallback(() => {
    const el = resultsRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - HEADER_OFFSET;
    if (window.scrollY <= top) return;
    window.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, []);

  const handlePageChange = useCallback(
    (nextPage: number) => {
      if (nextPage === page) return;
      search.setPage(nextPage);
      scrollToResults();
    },
    [page, search, scrollToResults],
  );

  const singleCategory = filters.categoryIds.length === 1 ? filters.categoryIds[0] : null;
  const singlePlatform = filters.platforms.length === 1 ? filters.platforms[0] : null;

  return (
    <>
      <Header />
      <main className="min-h-screen bg-surface-soft">
        <div ref={resultsRef} className="mx-auto max-w-[1280px] px-3 sm:px-6 pt-6 scroll-mt-20">
          {/* Inline page search */}
          <div className="mb-4 max-w-2xl">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-mute pointer-events-none" />
              <TextField
                type="text"
                placeholder="Tìm theo tên, danh mục..."
                aria-label="Tìm KOL"
                value={search.queryInput}
                onChange={(e) => search.setQueryInput(e.target.value)}
                className="pin-search h-12"
              />
            </div>
          </div>

          {/* Quick filter strip — horizontally scrollable on mobile */}
          <div className="flex items-center gap-2 overflow-x-auto pb-3 -mx-3 px-3 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <ChipButton
              className="shrink-0"
              active={filters.categoryIds.length === 0}
              onClick={() => search.setFilters({ categoryIds: [] })}
            >
              Tất cả
            </ChipButton>
            {(categories.data ?? []).slice(0, 12).map((cat) => (
              <ChipButton
                key={cat.id}
                className="shrink-0"
                active={filters.categoryIds.includes(cat.id)}
                onClick={() => search.setFilters({ categoryIds: singleCategory === cat.id ? [] : [cat.id] })}
              >
                {categoryDisplayLabel(cat)}
              </ChipButton>
            ))}

            <span className="mx-1 h-6 w-px bg-hairline shrink-0" aria-hidden />

            {PLATFORMS.map((p) => (
              <ChipButton
                key={p}
                className="shrink-0"
                active={filters.platforms.includes(p)}
                onClick={() => search.setFilters({ platforms: singlePlatform === p ? [] : [p] })}
              >
                {platformLabel[p]}
              </ChipButton>
            ))}
          </div>

          {/* Result count + actions */}
          <div className="flex items-center justify-between gap-4 pt-4 pb-2 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <h1
                aria-live="polite"
                className="font-display font-bold text-ink text-[20px] lg:text-[22px] tracking-tight"
              >
                {!data ? 'Đang tìm…' : (
                  <>
                    <span className="text-pin-red">{totalElements}</span> KOL phù hợp
                    {filters.q && <span className="text-mute font-normal text-[16px]"> với "{filters.q}"</span>}
                  </>
                )}
              </h1>
              {isRefreshing && (
                <AfSpinner size={16} className="shrink-0 text-mute" />
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {search.activeFilterCount > 0 && (
                <ActionButton
                  type="button"
                  onClick={search.clearFilters}
                  className="inline-flex items-center gap-1 text-sm font-bold text-ink hover:text-pin-red transition-colors"
                >
                  <X className="w-3.5 h-3.5" /> Xóa bộ lọc
                </ActionButton>
              )}
              <ActionButton
                type="button"
                onClick={() => setFiltersOpen(true)}
                className="inline-flex items-center gap-2 bg-surface-card text-ink rounded-full px-4 py-2 text-sm font-bold hover:bg-secondary-bg transition-colors"
                aria-label="Mở bộ lọc"
              >
                <SlidersHorizontal className="w-4 h-4" />
                Bộ lọc
                {search.activeFilterCount > 0 && (
                  <span className="grid place-items-center min-w-[20px] h-5 px-1 rounded-full bg-pin-red text-on-dark text-[10px]">
                    {search.activeFilterCount}
                  </span>
                )}
              </ActionButton>
              <DropdownField
                value={filters.sort}
                onValueChange={(value) => search.setFilters({ sort: value as SortValue })}
                aria-label="Sắp xếp KOL"
                className="max-w-full"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </DropdownField>
              <div role="group" aria-label="Kiểu hiển thị" className="inline-flex gap-1 rounded-full bg-surface-card p-1">
                <AfButton size="sm" variant={view === 'grid' ? 'primary' : 'ghost'} aria-pressed={view === 'grid'} onClick={() => search.setView('grid')}>
                  Lưới
                </AfButton>
                <AfButton size="sm" variant={view === 'table' ? 'primary' : 'ghost'} aria-pressed={view === 'table'} onClick={() => search.setView('table')}>
                  Bảng
                </AfButton>
              </div>
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-[1280px] px-3 sm:px-6 pb-16">
          {!data && !results.error ? (
            <DiscoverSkeleton />
          ) : !data ? (
            <EmptyState
              icon={<AlertTriangle className="size-6" aria-hidden="true" />}
              title="Không thể tải danh sách KOL"
              description="Vui lòng thử lại."
              action={(
                <ActionButton type="button" onClick={() => void results.refetch()} variant="secondary">
                  Thử lại
                </ActionButton>
              )}
            />
          ) : kols.length === 0 && !isStaleView ? (
            <EmptyState
              icon={<SearchX className="size-6" aria-hidden="true" />}
              title="Không tìm thấy KOL phù hợp"
              description="Thử bỏ bớt bộ lọc hoặc đổi từ khóa tìm kiếm"
              action={(
                <ActionButton type="button" onClick={search.reset} variant="accent">
                  Đặt lại tất cả
                </ActionButton>
              )}
            />
          ) : (
            <div
              aria-busy={results.isFetching}
              className={cn(
                'transition-opacity duration-150 ease-out motion-reduce:transition-none',
                isStaleView && 'opacity-60',
              )}
            >
              {view === 'grid' ? (
                <div className="pin-masonry kol-stagger kol-cv">
                  {kols.map((kol, index) => (
                    <KOLCard
                      key={kol.id}
                      kol={kol}
                      canFavorite={canFavorite}
                      eager={index < EAGER_CARDS}
                      priority={index === 0}
                    />
                  ))}
                </div>
              ) : (
                <KolResultsTable kols={kols} onPreview={setSelectedKol} />
              )}

              <div ref={pagerRef} onPointerEnter={prefetchNextPage} onFocus={prefetchNextPage}>
                <PaginationBar
                  page={page}
                  totalPages={totalPages}
                  total={totalElements}
                  pageSize={PAGE_SIZE}
                  onPage={handlePageChange}
                  className="mt-12"
                />
              </div>
            </div>
          )}
        </div>

        <AfDrawer
          open={filtersOpen}
          onOpenChange={setFiltersOpen}
          title="Bộ lọc"
          description="Thay đổi được áp dụng ngay khi bạn chọn."
          size="md"
          closeLabel="Đóng"
          className="kol-filter-drawer w-full sm:max-w-md bg-canvas"
          bodyClassName="px-5 pt-2 pb-6"
          footer={(
            <ActionButton type="button" onClick={() => setFiltersOpen(false)} variant="accent" className="w-full">
              {data ? `Xem ${totalElements} KOL` : 'Áp dụng'}
            </ActionButton>
          )}
        >
          <KolFilterPanel
            filters={filters}
            categories={categories.data}
            activeFilterCount={search.activeFilterCount}
            onChange={search.setFilters}
            onClear={search.clearFilters}
          />
        </AfDrawer>

        {selectedKol && <KOLDetailModal kol={selectedKol} onClose={() => setSelectedKol(null)} />}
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

/** First-paint placeholder: same tile shape as KOLCard so nothing shifts on arrival. */
function DiscoverSkeleton() {
  return (
    <div className="pin-masonry" aria-hidden="true">
      {Array.from({ length: 12 }).map((_, i) => (
        <div key={i} className="flex flex-col">
          <div className="aspect-[4/5] rounded-md bg-surface-card kol-shimmer" />
          <div className="px-1 pt-2 pb-3 space-y-1.5">
            <div className="h-3.5 w-3/4 rounded bg-surface-card kol-shimmer" />
            <div className="h-3 w-1/2 rounded bg-surface-card kol-shimmer" />
          </div>
        </div>
      ))}
    </div>
  );
}
