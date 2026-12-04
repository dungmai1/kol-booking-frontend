'use client';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { AdminHeader } from '@/components/admin-header';
import { useAuth } from '@/contexts/AuthContext';
import { AfSpinner } from '@fangxinyan/aster-ui/core';
import { ADMIN_DESKTOP_LOCK } from '@/lib/admin-nav';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading, isAuthenticated } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  // Admin screens that turn the page into one fixed viewport at desktop sizes (lg wide and at
  // least 700px tall), so their toolbar stays put and only the table/list scrolls. A short or
  // narrow window falls back to the normal page scroll. /admin, /admin/commission (stacked
  // widgets/charts) and any other admin page keep the document scroll.
  const locked = ADMIN_DESKTOP_LOCK.includes(pathname ?? '');

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      router.replace(`/auth/login?redirect=${encodeURIComponent(pathname || '/admin')}`);
      return;
    }
    if (user?.role !== 'ADMIN') {
      router.replace('/');
    }
  }, [isLoading, isAuthenticated, user, router, pathname]);

  if (isLoading || !isAuthenticated || user?.role !== 'ADMIN') {
    return (
      <main className="min-h-screen bg-surface-soft grid place-items-center">
        <div className="flex items-center gap-3 text-mute">
          <AfSpinner size={20} />
          <span className="text-sm font-semibold">Đang kiểm tra quyền truy cập…</span>
        </div>
      </main>
    );
  }

  return (
    // The wrapper carries the viewport lock for the pages listed in ADMIN_DESKTOP_LOCK:
    // header + main are one 100dvh column and the page's list/table is the only scrolling
    // region. For every other admin page the wrapper is display:contents, so header and
    // main stay siblings exactly as before and the document scrolls normally.
    <div
      className={
        locked
          ? 'bg-surface-soft flex flex-col min-h-[100dvh] lg:[@media(min-height:700px)]:h-[100dvh] lg:[@media(min-height:700px)]:overflow-hidden'
          : 'contents'
      }
    >
      <AdminHeader />
      <main className={locked ? 'flex-1 min-h-0 flex flex-col bg-surface-soft' : 'min-h-screen bg-surface-soft'}>
        <div
          className={
            locked
              ? 'flex flex-col min-h-0 flex-1 w-full mx-auto max-w-[1280px] px-4 sm:px-6 pt-6 pb-16'
              : 'mx-auto max-w-[1280px] px-4 sm:px-6 pt-6 pb-16'
          }
        >
          {children}
        </div>
      </main>
    </div>
  );
}
