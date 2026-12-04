'use client';

import { AfButton } from '@fangxinyan/aster-ui/core';
import { Eye, Star } from 'lucide-react';
import { MarketplaceTable } from '@/components/aster-table';
import { MediaImage } from '@/components/media-image';
import type { KolSummaryResponse } from '@/lib/api/types';
import { formatMinPrice } from '@/lib/utils';

/** Table view of KOL search results (formerly `/kol-profiles`, view "Bảng"). */
export function KolResultsTable({ kols, onPreview }: {
  kols: KolSummaryResponse[];
  onPreview: (kol: KolSummaryResponse) => void;
}) {
  return (
    <div className="bg-canvas rounded-md kol-surface overflow-x-auto">
      <MarketplaceTable
        label="Danh sách hồ sơ KOL"
        headers={[
          { title: 'Hồ sơ' },
          { title: 'Người theo dõi' },
          { title: 'Đánh giá' },
          { title: 'Từ' },
          { title: 'Hành động', align: 'right' },
        ]}
        rows={kols.map((kol) => ({
          id: kol.id,
          cells: [
            <div key="profile" className="flex items-center gap-3">
              <MediaImage
                src={kol.avatarUrl}
                alt={kol.displayName}
                className="w-10 h-10 rounded-full object-cover"
                loading="lazy"
                sizes="40px"
                fallback={(
                  <div aria-hidden="true" className="grid place-items-center w-10 h-10 rounded-full bg-ink text-on-dark font-bold text-sm">
                    {kol.displayName[0]}
                  </div>
                )}
              />
              <p className="font-bold text-ink text-sm">{kol.displayName}</p>
            </div>,
            <div key="followers" className="text-sm font-bold text-ink">
              {kol.maxFollowerCount >= 1_000_000
                ? `${(kol.maxFollowerCount / 1_000_000).toFixed(1)}M`
                : `${(kol.maxFollowerCount / 1_000).toFixed(0)}K`}
            </div>,
            <div key="rating" className="inline-flex items-center gap-1">
              <Star className="w-3.5 h-3.5 fill-ink text-ink" />
              <span className="text-sm font-bold text-ink">{kol.avgRating > 0 ? kol.avgRating.toFixed(1) : '—'}</span>
            </div>,
            <div key="price" className="text-sm font-bold text-ink">{formatMinPrice(kol.minPrice)}</div>,
            <div key="action" className="text-right">
              <AfButton
                size="lg"
                variant="subtle"
                aria-label="Xem hồ sơ"
                tip="Xem hồ sơ"
                icon={<Eye className="size-4" aria-hidden="true" />}
                onClick={() => onPreview(kol)}
              />
            </div>,
          ],
        }))}
      />
    </div>
  );
}
