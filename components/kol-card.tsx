'use client';

import { Heart, Star } from 'lucide-react';
import Link from 'next/link';
import { memo, useState } from 'react';
import { ActionButton } from '@/components/aster-controls';
import { MediaImage } from '@/components/media-image';
import { brandApi } from '@/lib/api/brand';
import type { KolSummaryResponse } from '@/lib/api/types';
import { rememberKolCard } from '@/lib/kol-navigation-preview';
import { prefetchKolPublicProfile } from '@/lib/query/queries';
import { formatMinPrice } from '@/lib/utils';

function formatFollowers(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return `${n}`;
}

/**
 * Pin-card for the KOL discovery grid.
 *
 * Per DESIGN.md §Components: container is `surface-card` with `rounded-md`
 * (16px), no internal padding — the photograph IS the card. Image area is
 * locked to 4:5 so nothing shifts when the photo arrives.
 *
 * Hover/focus warms the profile into the client cache, so the click lands on
 * real content instead of a skeleton. `canFavorite` adds the BRAND heart toggle.
 */
export const KOLCard = memo(function KOLCard({
  kol,
  canFavorite = false,
  eager = false,
  priority = false,
}: {
  kol: KolSummaryResponse;
  canFavorite?: boolean;
  /** First row of the grid: load the photo eagerly. */
  eager?: boolean;
  /** The route's LCP photo: eager and fetched at high priority. */
  priority?: boolean;
}) {
  const warm = () => prefetchKolPublicProfile(kol.slug);

  return (
    <Link
      href={`/kol/${kol.slug}`}
      onNavigate={() => rememberKolCard(kol)}
      onMouseEnter={warm}
      onFocus={warm}
      onTouchStart={warm}
      className="pin-card group flex flex-col h-full"
      aria-label={kol.displayName}
    >
      <div className="relative w-full aspect-[4/5] bg-secondary-bg overflow-hidden rounded-md">
        <MediaImage
          src={kol.avatarUrl}
          alt={kol.displayName}
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-[1.02]"
          loading={eager ? 'eager' : 'lazy'}
          priority={priority}
          sizes="(min-width: 1920px) 300px, (min-width: 1440px) 280px, (min-width: 1024px) 24vw, (min-width: 768px) 32vw, (min-width: 480px) 48vw, 100vw"
          fallback={(
            <div aria-hidden="true" className="absolute inset-0 grid place-items-center bg-gradient-to-br from-secondary-bg to-stone">
              <span className="font-display font-extrabold text-6xl text-mute">
                {kol.displayName[0]}
              </span>
            </div>
          )}
        />

        <span className="pin-overlay-pill bottom-3 left-3">
          {formatMinPrice(kol.minPrice)}
        </span>

        {canFavorite && <FavoriteToggle kolId={kol.id} initial={kol.isFavorite ?? false} />}
      </div>

      <div className="flex items-center justify-between gap-2 px-1 pt-2 pb-3 mt-auto">
        <div className="min-w-0">
          <p className="font-bold text-sm text-ink truncate">{kol.displayName}</p>
          <p className="text-xs text-mute truncate">
            {formatFollowers(kol.maxFollowerCount)} người theo dõi
            {kol.city && ` · ${kol.city}`}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Star className="w-3.5 h-3.5 fill-ink text-ink" />
          <span className="text-xs font-bold text-ink">
            {kol.avgRating > 0 ? kol.avgRating.toFixed(1) : 'Mới'}
          </span>
        </div>
      </div>
    </Link>
  );
});

function FavoriteToggle({ kolId, initial }: { kolId: number; initial: boolean }) {
  const [isFavorite, setIsFavorite] = useState(initial);
  const [pending, setPending] = useState(false);
  // Only a click plays the heart "pop"; initial favourites render still.
  const [touched, setTouched] = useState(false);

  async function toggle(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (pending) return;
    const next = !isFavorite;
    setTouched(true);
    setIsFavorite(next);
    setPending(true);
    try {
      if (next) await brandApi.addFavorite(kolId);
      else await brandApi.removeFavorite(kolId);
    } catch {
      setIsFavorite(!next);
    } finally {
      setPending(false);
    }
  }

  return (
    <ActionButton
      type="button"
      onClick={toggle}
      aria-pressed={isFavorite}
      aria-label={isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
      className="absolute top-3 right-3 grid place-items-center w-9 h-9 rounded-full bg-canvas/90 backdrop-blur-sm text-ink hover:bg-canvas transition-colors shadow-[0_2px_8px_rgba(0,0,0,0.12)]"
    >
      <Heart
        key={touched ? String(isFavorite) : 'idle'}
        className={`w-4 h-4 transition-colors ${isFavorite ? 'fill-pin-red text-pin-red' : 'text-ink'} ${touched && isFavorite ? 'kol-heart-pop' : ''}`}
      />
    </ActionButton>
  );
}
