'use client';

import { api } from '@/lib/api/client';
import { brandApi } from '@/lib/api/brand';
import { categoriesApi } from '@/lib/api/categories';
import { kolApi } from '@/lib/api/kol';
import { productsApi } from '@/lib/api/products';
import { reviewsApi } from '@/lib/api/reviews';
import type { KolSearchParams, ProductBrowseParams } from '@/lib/api/types';
import { fetchQuery, prefetchQuery, STALE, useQuery } from './cache';

/**
 * Class-A (catalogue) queries only. Keys are stable strings; the fetcher is a pure function of the key.
 */

export const queryKeys = {
  categories: 'categories',
  kolSearch: (params: KolSearchParams) => `kols/search${canonicalQuery(params)}`,
  kolPublic: (slug: string) => `kols/public/${slug}`,
  productBrowse: (params: ProductBrowseParams) => `products${canonicalQuery(params)}`,
  userReviews: (userId: number, page: number, size: number) => `reviews/user/${userId}?page=${page}&size=${size}`,
  myKolProfile: 'me/kol',
  myBrandProfile: 'me/brand',
};

/** Same params in any order (and array order) map to the same key. */
function canonicalQuery(params: object): string {
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(params).sort()) {
    const value = (params as Record<string, unknown>)[key];
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      sorted[key] = [...value].map(String).sort();
    } else sorted[key] = value;
  }
  return api.buildQuery(sorted);
}

export function useCategories() {
  return useQuery(queryKeys.categories, () => categoriesApi.getAll(), { staleTime: STALE.reference });
}

export function useKolSearchResults(params: KolSearchParams) {
  return useQuery(queryKeys.kolSearch(params), () => kolApi.search(params), {
    staleTime: STALE.catalogue,
    keepPreviousData: true,
  });
}

/** Public campaign list (`/products`): same cache policy as the KOL search on `/discover`. */
export function useProductBrowse(params: ProductBrowseParams) {
  return useQuery(queryKeys.productBrowse(params), () => productsApi.browse(params), {
    staleTime: STALE.catalogue,
    keepPreviousData: true,
  });
}

export function prefetchKolSearch(params: KolSearchParams) {
  prefetchQuery(queryKeys.kolSearch(params), () => kolApi.search(params), STALE.catalogue);
}

export function useKolPublicProfile(slug: string) {
  return useQuery(queryKeys.kolPublic(slug), () => kolApi.getPublicProfile(slug), { staleTime: STALE.catalogue });
}

/** Warm the destination of a KOL card on hover/focus so the click lands on cached content. */
export function prefetchKolPublicProfile(slug: string) {
  prefetchQuery(queryKeys.kolPublic(slug), () => kolApi.getPublicProfile(slug), STALE.catalogue);
}

export function useUserReviews(userId: number | null | undefined, page = 0, size = 10) {
  return useQuery(
    userId ? queryKeys.userReviews(userId, page, size) : null,
    () => reviewsApi.getByUser(userId as number, page, size),
    { staleTime: STALE.catalogue },
  );
}

export function useMyKolProfile(enabled: boolean) {
  return useQuery(queryKeys.myKolProfile, () => kolApi.getMyProfile(), { staleTime: STALE.own, enabled });
}

export function useMyBrandProfile(enabled: boolean) {
  return useQuery(queryKeys.myBrandProfile, () => brandApi.getMyProfile(), { staleTime: STALE.own, enabled });
}

/** Promise form for code that is not a hook (shares the cached `categories` entry). */
export function getCategoriesCached() {
  return fetchQuery(queryKeys.categories, () => categoriesApi.getAll(), STALE.reference);
}
