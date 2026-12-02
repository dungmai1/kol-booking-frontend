'use client';

import { resolveMediaUrl } from '@/lib/api/client';
import type { Role } from '@/lib/api/types';
import { useMyBrandProfile, useMyKolProfile } from '@/lib/query/queries';

function initialsFrom(text: string | undefined): string {
  const trimmed = text?.trim();
  if (!trimmed) return 'U';
  return trimmed[0].toUpperCase();
}

/**
 * Header avatar + label. Reads the own profile through the client cache, so the header no longer
 * re-requests `/kols/me` or `/brands/me` on every page transition (and shares the entry with any
 * page that reads the same profile through the cache).
 */
export function useUserAvatar(email: string | undefined, role: Role | undefined) {
  const kol = useMyKolProfile(role === 'KOL');
  const brand = useMyBrandProfile(role === 'BRAND');

  let avatarSrc: string | null = null;
  let label = '';

  if (role === 'ADMIN') {
    label = email ?? '';
  } else if (role === 'KOL') {
    const profile = kol.data;
    avatarSrc = profile?.avatarUrl ? resolveMediaUrl(profile.avatarUrl) : null;
    if (profile) label = profile.displayName || email || '';
    else if (kol.error) label = email ?? '';
  } else if (role === 'BRAND') {
    const profile = brand.data;
    avatarSrc = profile?.logoUrl ? resolveMediaUrl(profile.logoUrl) : null;
    if (profile) label = profile.companyName || profile.contactName || email || '';
    else if (brand.error) label = email ?? '';
  }

  return {
    avatarSrc,
    label,
    initials: initialsFrom(label || email),
  };
}
