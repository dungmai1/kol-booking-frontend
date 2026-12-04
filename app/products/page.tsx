'use client';

import { DropdownField, ActionButton, TextField } from '@/components/aster-controls';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, SlidersHorizontal, Loader2, PackageOpen, Plus, ClipboardList } from 'lucide-react';
import { Header } from '@/components/header';
import { ProductCard } from '@/components/product-card';
import { PaginationBar } from '@/components/pagination-bar';
import { getCategoriesCached, useProductBrowse } from '@/lib/query/queries';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import type { CategoryResponse, Platform, ProductBrowseParams } from '@/lib/api/types';
import { PLATFORM_LABEL, PLATFORM_OPTIONS } from '@/lib/products/meta';
import { CurrencyInput } from '@/components/currency-input';
import { EmptyState } from '@/components/page-state';

const PAGE_SIZE = 12;

interface Filters {
  q: string;
  categoryId: string;
  platform: string;
  minBudget: string;
  maxBudget: string;
}

const EMPTY_FILTERS: Filters = {
  q: '',
  categoryId: '',
  platform: '',
  minBudget: '',
  maxBudget: '',
};

export default function ProductsBrowsePage() {
  const { user } = useAuth();
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [page, setPage] = useState(0);

  // Draft filters (form) vs applied filters (committed to the query).
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<Filters>(EMPTY_FILTERS);

  useEffect(() => {
    getCategoriesCached().then(setCategories).catch(() => setCategories([]));
  }, []);

  // Client cache (same as /discover): a revisit within the stale window paints from cache with no
  // request; while another page/filter loads, the previous results stay on screen, dimmed.
  const params = useMemo<ProductBrowseParams>(() => ({
    q: applied.q.trim() || undefined,
    categoryId: applied.categoryId ? Number(applied.categoryId) : undefined,
    platform: (applied.platform as Platform) || undefined,
    minBudget: applied.minBudget ? Number(applied.minBudget) : undefined,
    maxBudget: applied.maxBudget ? Number(applied.maxBudget) : undefined,
    page,
    size: PAGE_SIZE,
  }), [applied, page]);
  const results = useProductBrowse(params);
  const products = results.data?.content ?? [];
  const totalPages = results.data?.totalPages ?? 0;
  const totalElements = results.data?.totalElements ?? 0;
  const isLoading = results.isLoading;
  const error = results.error
    ? results.error instanceof Error ? results.error.message : 'Không thể tải danh sách sản phẩm.'
    : '';

  function applyFilters(e?: React.FormEvent) {
    e?.preventDefault();
    setPage(0);
    setApplied(draft);
  }

  function resetFilters() {
    setDraft(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setPage(0);
  }

  // Flatten category tree (parent + children) for the dropdown.
  const flatCategories: CategoryResponse[] = categories.flatMap((c) => [c, ...(c.children ?? [])]);
  const hasActiveFilters = JSON.stringify(applied) !== JSON.stringify(EMPTY_FILTERS);

  return (
    <>
      <Header />
      <main className="min-h-screen bg-surface-soft">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 pt-8 pb-16">
          {/* Heading + role CTA */}
          <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
            <div>
              <h1 className="font-display font-bold text-ink text-[28px] lg:text-[40px] tracking-[-0.8px]">
                Chiến dịch đang tuyển KOL
              </h1>
              <p className="text-mute mt-1.5">
                Khám phá tin đăng từ các thương hiệu và ứng tuyển vào chiến dịch phù hợp.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {user?.role === 'BRAND' && (
                <>
                  <Link href="/products/manage" className="btn-pin-secondary">
                    <ClipboardList className="w-4 h-4" />
                    Tin của tôi
                  </Link>
                  <Link href="/products/new" className="btn-pin-primary">
                    <Plus className="w-4 h-4" />
                    Đăng sản phẩm
                  </Link>
                </>
              )}
              {user?.role === 'KOL' && (
                <Link href="/applications/mine" className="btn-pin-secondary">
                  <ClipboardList className="w-4 h-4" />
                  Ứng tuyển của tôi
                </Link>
              )}
            </div>
          </div>

          {/* Filter bar */}
          <form
            onSubmit={applyFilters}
            className="bg-canvas rounded-2xl kol-surface p-4 mb-8"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-4 relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-mute pointer-events-none" />
                <TextField
                  type="text"
                  value={draft.q}
                  onChange={(e) => setDraft((d) => ({ ...d, q: e.target.value }))}
                  placeholder="Tìm theo tiêu đề, mô tả…"
                  className="w-full h-11 pl-9 pr-3 rounded-xl border border-hairline bg-surface-soft focus:bg-canvas focus:border-ink focus:outline-none text-sm"
                />
              </div>

              <DropdownField
                value={draft.categoryId}
                onValueChange={(value) => setDraft((d) => ({ ...d, categoryId: value }))} aria-label="Danh mục chiến dịch"
                className="max-w-full md:col-span-3"
              >
                <option value="">Tất cả danh mục</option>
                {flatCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </DropdownField>

              <DropdownField
                value={draft.platform}
                onValueChange={(value) => setDraft((d) => ({ ...d, platform: value }))} aria-label="Nền tảng"
                className="max-w-full md:col-span-2"
              >
                <option value="">Mọi nền tảng</option>
                {PLATFORM_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {PLATFORM_LABEL[p]}
                  </option>
                ))}
              </DropdownField>

              <CurrencyInput
                value={draft.minBudget}
                onValueChange={(digits) => setDraft((d) => ({ ...d, minBudget: digits }))}
                placeholder="Ngân sách từ"
                className="md:col-span-1 h-11 px-3 rounded-xl border border-hairline bg-surface-soft focus:border-ink focus:outline-none text-sm"
              />
              <CurrencyInput
                value={draft.maxBudget}
                onValueChange={(digits) => setDraft((d) => ({ ...d, maxBudget: digits }))}
                placeholder="đến"
                className="md:col-span-1 h-11 px-3 rounded-xl border border-hairline bg-surface-soft focus:border-ink focus:outline-none text-sm"
              />

              <ActionButton type="submit" variant="accent" className="md:col-span-1">
                <SlidersHorizontal className="w-4 h-4" />
                Lọc
              </ActionButton>
            </div>
            {hasActiveFilters && (
              <div className="mt-3 flex items-center gap-3">
                <span className="text-xs text-mute">{totalElements} kết quả</span>
                <ActionButton
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-bold text-ink hover:text-pin-red"
                >
                  Xoá bộ lọc
                </ActionButton>
              </div>
            )}
          </form>

          {/* Results */}
          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="rounded-2xl kol-surface bg-canvas overflow-hidden">
                  <div className="aspect-[16/10] bg-surface-card kol-shimmer" />
                  <div className="p-4 space-y-3">
                    <div className="h-4 bg-surface-card rounded kol-shimmer" />
                    <div className="h-4 w-2/3 bg-surface-card rounded kol-shimmer" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="py-20 text-center">
              <p className="text-pin-red font-semibold mb-4">{error}</p>
              <ActionButton onClick={() => void results.refetch()} variant="secondary">
                Thử lại
              </ActionButton>
            </div>
          ) : products.length === 0 && !results.isPlaceholder ? (
            <EmptyState
              icon={<PackageOpen className="size-6" aria-hidden="true" />}
              title="Chưa có chiến dịch nào"
              description={hasActiveFilters
                ? 'Không tìm thấy tin đăng khớp bộ lọc. Thử nới rộng tiêu chí.'
                : 'Hiện chưa có thương hiệu nào đăng tin tuyển KOL.'}
              action={hasActiveFilters ? (
                <ActionButton onClick={resetFilters} variant="secondary">
                  Xoá bộ lọc
                </ActionButton>
              ) : undefined}
            />
          ) : (
            <div
              aria-busy={results.isFetching}
              className={cn(
                'transition-opacity duration-150 ease-out motion-reduce:transition-none',
                results.isPlaceholder && 'opacity-60',
              )}
            >
              <div className="kol-stagger grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {products.map((p, index) => (
                  <ProductCard key={p.id} product={p} priority={index === 0} />
                ))}
              </div>
              <PaginationBar page={page} totalPages={totalPages} total={totalElements} pageSize={PAGE_SIZE} onPage={setPage} />
            </div>
          )}
        </div>
      </main>
    </>
  );
}
