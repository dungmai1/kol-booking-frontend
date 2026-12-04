'use client';

import { usePathname } from 'next/navigation';
import { ADMIN_DESKTOP_LOCK } from '@/lib/admin-nav';

/**
 * The admin layout (header + tab bar) persists between admin pages, so only the
 * page body re-mounts here and fades in (see `.kol-page` in globals.css).
 *
 * For the pages in ADMIN_DESKTOP_LOCK this wrapper also passes the layout's flex column
 * through, so a page can size its table/list as the one scrolling region. The className is
 * byte-for-byte `.kol-page` everywhere else.
 */
export default function AdminTemplate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const locked = ADMIN_DESKTOP_LOCK.includes(pathname ?? '');
  return (
    <div className={locked ? 'kol-page flex flex-col min-h-0 flex-1' : 'kol-page'}>
      {children}
    </div>
  );
}
