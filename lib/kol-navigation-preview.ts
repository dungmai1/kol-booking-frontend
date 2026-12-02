import type { KolSummaryResponse } from '@/lib/api/types';

// A single public card's identity, not a cache of account or booking data.
type Preview = Pick<KolSummaryResponse, 'slug' | 'displayName' | 'avatarUrl' | 'city' | 'country'>;
let last: Preview | undefined;
export function rememberKolCard({ slug, displayName, avatarUrl, city, country }: Preview) {
  last = { slug, displayName, avatarUrl, city, country };
}
export function getKolCard(slug: string) {
  return last?.slug === slug ? last : undefined;
}
