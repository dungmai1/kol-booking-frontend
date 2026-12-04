import Link from 'next/link';
import { Users, CalendarClock, Briefcase, ImageIcon } from 'lucide-react';
import type { ProductResponse } from '@/lib/api/types';
import { ProductStatusPill } from '@/components/product-status-pill';
import { brandProfilePath } from '@/lib/brands/display';
import { MediaImage } from '@/components/media-image';
import {
  PLATFORM_LABEL,
  vnd,
  formatFollowers,
  formatDate,
  daysUntil,
  isProductDeadlineExpired,
} from '@/lib/products/meta';

/**
 * Browse card for a brand product posting. Used on the public/KOL `/products`
 * grid. Resizes the photo through `MediaImage`; on `/products` the first photo is
 * the LCP element, so that card passes `priority`.
 */
export function ProductCard({ product, priority = false }: { product: ProductResponse; priority?: boolean }) {
  const left = daysUntil(product.deadline);
  const deadlineExpired = isProductDeadlineExpired(product.deadline);
  const deadlineSoon = left != null && left >= 0 && left <= 3;

  return (
    <article className="kol-lift group flex flex-col bg-canvas rounded-2xl kol-surface overflow-hidden">
      <Link
        href={`/products/${product.id}`}
        className="block relative aspect-[16/10] bg-surface-card overflow-hidden"
      >
        {product.imageUrl ? (
          <MediaImage
            src={product.imageUrl}
            alt={product.title}
            priority={priority}
            loading="lazy"
            sizes="(min-width: 1280px) 300px, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
        ) : (
          <div className="w-full h-full grid place-items-center text-mute">
            <ImageIcon className="w-10 h-10" />
          </div>
        )}
        <div className="absolute top-3 left-3">
          <ProductStatusPill status={product.status} />
        </div>
        {(deadlineSoon || deadlineExpired) && (
          <div className="absolute top-3 right-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-pin-red text-on-dark">
            <CalendarClock className="w-3 h-3" />
            {deadlineExpired ? 'Đã quá hạn' : left === 0 ? 'Hết hạn hôm nay' : `Còn ${left} ngày`}
          </div>
        )}
      </Link>

      <div className="flex flex-col flex-1 p-4">
        {product.brandCompanyName && (
          <Link
            href={brandProfilePath(product.brandProfileId)}
            className="text-xs font-semibold text-mute mb-1 truncate inline-flex items-center gap-1 hover:text-pin-red transition-colors w-fit max-w-full"
          >
            <Briefcase className="w-3 h-3 shrink-0" />
            <span className="truncate">{product.brandCompanyName}</span>
          </Link>
        )}
        <Link href={`/products/${product.id}`} className="block mb-2">
          <h3 className="font-display font-bold text-ink text-[16px] leading-snug line-clamp-2 group-hover:text-pin-red transition-colors">
            {product.title}
          </h3>
        </Link>

        <div className="flex flex-wrap items-center gap-1.5 mb-3">
          {product.requiredPlatform && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-surface-card text-ink">
              {PLATFORM_LABEL[product.requiredPlatform]}
            </span>
          )}
          {product.categoryName && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-surface-card text-ink">
              {product.categoryName}
            </span>
          )}
          {product.minFollowers != null && product.minFollowers > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-surface-card text-ink inline-flex items-center gap-1">
              <Users className="w-3 h-3" />
              {formatFollowers(product.minFollowers)}+
            </span>
          )}
        </div>

        <div className="mt-auto flex items-end justify-between pt-2 border-t border-hairline-soft">
          <div>
            <p className="text-[11px] text-mute">Ngân sách</p>
            <p className="font-display font-extrabold text-ink text-[17px]">
              {product.budget != null && product.budget > 0 ? vnd.format(product.budget) : 'Thỏa thuận'}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-mute">Ứng tuyển</p>
            <p className="font-bold text-ink text-sm">{product.applicationCount}</p>
          </div>
        </div>

        {product.deadline && !deadlineSoon && (
          <p className={`text-[11px] mt-2 inline-flex items-center gap-1 ${deadlineExpired ? 'text-pin-red font-semibold' : 'text-mute'}`}>
            <CalendarClock className="w-3 h-3" />
            {deadlineExpired ? 'Quá hạn:' : 'Hạn:'} {formatDate(product.deadline)}
          </p>
        )}
      </div>
    </article>
  );
}
