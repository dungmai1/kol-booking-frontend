'use client';

import { MarketplaceTable } from '@/components/aster-table';
import { AfButton, AfInput, AfSelect } from '@fangxinyan/aster-ui/core';
import { Header } from '@/components/header';
import { kolApi } from '@/lib/api/kol';
import { categoriesApi } from '@/lib/api/categories';
import type { KolSummaryResponse, CategoryResponse } from '@/lib/api/types';
import { Search, Loader2, Eye, Star } from 'lucide-react';
import { PaginationBar } from '@/components/pagination-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KOLDetailModal } from '@/components/kol-detail-modal';
import { KOLCard } from '@/components/kol-card';
import { formatMinPrice } from '@/lib/utils';
import { MediaImage } from '@/components/media-image';

const sortLabels = {
  followers: 'Nhiều người theo dõi',
  rating: 'Đánh giá cao',
  featured: 'Nổi bật',
  price_asc: 'Giá thấp',
};
type Sort = keyof typeof sortLabels;
const sortOptions = Object.entries(sortLabels).map(([value, label]) => ({ value, label }));

export default function KOLProfilesPage() {
  const [kols, setKols] = useState<KolSummaryResponse[]>([]);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | ''>('');
  const [sortBy, setSortBy] = useState<Sort>('followers');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [selectedKOL, setSelectedKOL] = useState<KolSummaryResponse | null>(null);

  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);

  useEffect(() => {
    categoriesApi.getAll().then(setCategories).catch(() => {});
  }, []);

  const fetchKols = useCallback(async (currentPage = 0) => {
    setIsLoading(true);
    setError('');
    try {
      const res = await kolApi.search({
        page: currentPage,
        size: 24,
        sort: sortBy,
        ...(searchQuery && { q: searchQuery }),
        ...(selectedCategoryId && { categoryIds: [selectedCategoryId as number] }),
      });
      setKols(res.content);
      setTotalPages(res.totalPages);
      setTotalElements(res.totalElements);
      setPage(currentPage);
    } catch {
      setError('Không thể tải danh sách KOL. Vui lòng thử lại.');
    } finally {
      setIsLoading(false);
    }
  }, [searchQuery, selectedCategoryId, sortBy]);

  const isFirstProfilesFetch = useRef(true);
  useEffect(() => {
    // First fetch fires on mount; later changes (typing, filters) stay debounced.
    if (isFirstProfilesFetch.current) {
      isFirstProfilesFetch.current = false;
      void fetchKols(0);
      return;
    }
    const timer = setTimeout(() => fetchKols(0), 350);
    return () => clearTimeout(timer);
  }, [fetchKols]);

  return (
    <>
      <Header />
      <main className="min-h-screen bg-surface-soft">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 pt-10 pb-4">
          <h1 className="font-display font-bold text-ink text-[28px] lg:text-[44px] tracking-[-0.8px]">Hồ sơ KOL</h1>
          <p className="text-mute mt-2 max-w-xl">Khám phá đầy đủ các nhà sáng tạo nội dung trên nền tảng — duyệt theo lưới hoặc bảng.</p>
        </div>

        {/* Sticky filter strip */}
        <div className="sticky top-16 z-40 bg-surface-soft/95 backdrop-blur border-b border-hairline">
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6 py-3 flex flex-wrap gap-3 items-center">
            <AfInput
              size="lg"
              className="min-w-[min(240px,100%)] flex-1"
              icon={<Search className="size-4 text-mute" aria-hidden="true" />}
              aria-label="Tìm theo tên KOL"
              placeholder="Tìm theo tên KOL..."
              value={searchQuery}
              onValueChange={setSearchQuery}
            />
            <AfSelect
              size="lg"
              aria-label="Danh mục"
              value={selectedCategoryId === '' ? 'all' : String(selectedCategoryId)}
              onValueChange={(value) => setSelectedCategoryId(value === 'all' ? '' : Number(value))}
              options={[
                { value: 'all', label: 'Tất cả danh mục' },
                ...categories.map((cat) => ({ value: String(cat.id), label: cat.name })),
              ]}
            />
            <AfSelect
              size="lg"
              aria-label="Sắp xếp"
              value={sortBy}
              onValueChange={(value) => setSortBy(value as Sort)}
              options={sortOptions}
            />
            <div role="group" aria-label="Kiểu hiển thị" className="inline-flex gap-1 rounded-full bg-surface-card p-1">
              <AfButton size="lg" variant={viewMode === 'grid' ? 'primary' : 'ghost'} aria-pressed={viewMode === 'grid'} onClick={() => setViewMode('grid')}>
                Lưới
              </AfButton>
              <AfButton size="lg" variant={viewMode === 'table' ? 'primary' : 'ghost'} aria-pressed={viewMode === 'table'} onClick={() => setViewMode('table')}>
                Bảng
              </AfButton>
            </div>

            <span className="text-sm font-bold text-mute ml-auto">
              {isLoading ? 'Đang tải…' : `${totalElements} KOL`}
            </span>
          </div>
        </div>

        <div className="mx-auto max-w-[1280px] px-3 sm:px-6 py-8">
          {isLoading ? (
            <div className="flex items-center justify-center py-32">
              <Loader2 className="w-10 h-10 text-pin-red animate-spin" />
            </div>
          ) : error ? (
            <div className="bg-canvas rounded-md border border-hairline p-12 text-center">
              <p className="text-pin-red font-bold mb-4">{error}</p>
              <AfButton size="lg" onClick={() => fetchKols(0)}>Thử lại</AfButton>
            </div>
          ) : kols.length === 0 ? (
            <div className="bg-canvas rounded-md border border-hairline p-12 text-center">
              <p className="text-ink font-bold mb-2">Không tìm thấy KOL</p>
              <p className="text-mute">Thử điều chỉnh bộ lọc hoặc từ khóa tìm kiếm.</p>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="pin-masonry">
              {kols.map((kol) => (
                <KOLCard key={kol.id} kol={kol} />
              ))}
            </div>
          ) : (
            <div className="bg-canvas rounded-md border border-hairline overflow-x-auto">
              <MarketplaceTable
                label="Danh sách hồ sơ KOL"
                headers={[
                  { title: "Hồ sơ" },
                  { title: "Người theo dõi" },
                  { title: "Đánh giá" },
                  { title: "Từ" },
                  { title: 'Hành động', align: 'right' },
                ]}
                rows={kols.map((kol) => {
                  return {
                    id: kol.id,
                    cells: [
                      <>
                        <div className="flex items-center gap-3">
                          <MediaImage
                            src={kol.avatarUrl}
                            alt={kol.displayName}
                            className="w-10 h-10 rounded-full object-cover"
                            fallback={(
                              <div aria-hidden="true" className="grid place-items-center w-10 h-10 rounded-full bg-ink text-on-dark font-bold text-sm">
                                {kol.displayName[0]}
                              </div>
                            )}
                          />
                          <p className="font-bold text-ink text-sm">{kol.displayName}</p>
                        </div>
                      </>,
                      <div className="text-sm font-bold text-ink">
                        {kol.maxFollowerCount >= 1_000_000
                          ? `${(kol.maxFollowerCount / 1_000_000).toFixed(1)}M`
                          : `${(kol.maxFollowerCount / 1_000).toFixed(0)}K`}
                      </div>,
                      <>
                        <div className="inline-flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 fill-ink text-ink" />
                          <span className="text-sm font-bold text-ink">{kol.avgRating > 0 ? kol.avgRating.toFixed(1) : '—'}</span>
                        </div>
                      </>,
                      <div className="text-sm font-bold text-ink">{formatMinPrice(kol.minPrice)}</div>,
                      <div className="text-right">
                        <AfButton
                          size="lg"
                          variant="subtle"
                          aria-label="Xem hồ sơ"
                          tip="Xem hồ sơ"
                          icon={<Eye className="size-4" aria-hidden="true" />}
                          onClick={() => setSelectedKOL(kol)}
                        />
                      </div>,
                    ],
                  };
                })}
              />
            </div>
          )}

          <PaginationBar
            page={page}
            totalPages={totalPages}
            total={totalElements}
            pageSize={24}
            onPage={fetchKols}
          />
        </div>

        {selectedKOL && (
          <KOLDetailModal kol={selectedKOL} onClose={() => setSelectedKOL(null)} />
        )}
      </main>
    </>
  );
}
