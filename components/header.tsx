'use client';

import { ActionButton } from '@/components/aster-controls';
import Link from 'next/link';
import { AfAvatar, AfButton, AfInput } from '@fangxinyan/aster-ui/core';
import { useRouter } from 'next/navigation';
import { Bot, Menu, X, Search, LogOut, User, LayoutDashboard, Settings, Megaphone, ClipboardList, ShieldCheck, BarChart2, Wallet, FileText } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { NotificationBell } from '@/components/notification-bell';
import { useUserAvatar } from '@/hooks/use-user-avatar';

/**
 * Shared marketplace navigation: brand mark, pill search, and account actions.
 */
export function Header() {
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const { avatarSrc, label, initials } = useUserAvatar(user?.email, user?.role);
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  // Defer auth-dependent UI until after mount to avoid SSR/client hydration mismatch
  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  async function handleLogout() {
    setUserMenuOpen(false);
    await logout();
    router.push('/');
  }

  return (
    <>
    <header className="bg-canvas border-b border-hairline sticky top-0 z-50">
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 h-16 flex items-center gap-4">
        {/* KOL Hub monogram: white K on the same red as the wordmark. */}
        <Link href="/" aria-label="KOL Hub" className="flex items-center gap-2 shrink-0">
          <span
            className="grid place-items-center w-8 h-8 rounded-full bg-pin-red text-on-dark font-extrabold text-base"
            aria-hidden
          >
            K
          </span>
          <span className="font-display font-extrabold text-lg text-pin-red tracking-tight hidden sm:inline">
            KOL Hub
          </span>
        </Link>

        {/* Ghost link cluster (visible on desktop) */}
        <nav className="hidden lg:flex items-center gap-1 shrink-0">
          <Link href="/discover" className="px-3 py-2 text-ink font-semibold text-[15px] hover:bg-surface-card rounded-full transition-colors">
            Khám phá
          </Link>
          <Link href="/discover?view=table" className="px-3 py-2 text-ink font-semibold text-[15px] hover:bg-surface-card rounded-full transition-colors">
            Hồ sơ KOL
          </Link>
          <Link href="/products" className="px-3 py-2 text-ink font-semibold text-[15px] hover:bg-surface-card rounded-full transition-colors">
            Chiến dịch
          </Link>
          <Link href="/ai-assistant" className="px-3 py-2 text-ink font-semibold text-[15px] hover:bg-surface-card rounded-full transition-colors">
            AI KOL
          </Link>
        </nav>

        {/* Centered pill search bar */}
        <div className="flex-1 max-w-[640px] mx-auto">
          <div className="hidden md:block">
            <AfInput
              size="lg"
              className="w-full"
              icon={<Search className="size-4 text-mute" aria-hidden="true" />}
              placeholder="Tìm kiếm KOL…"
              aria-label="Tìm kiếm"
              onPressEnter={(e) => {
                const query = e.currentTarget.value.trim();
                router.push(query ? `/discover?q=${encodeURIComponent(query)}` : '/discover');
              }}
            />
          </div>
          {/* Mobile: search collapses to a circular icon button.
              Use Link (not router.push) so Next.js prefetches /discover. */}
          <Link
            href="/discover"
            prefetch
            className="md:hidden grid place-items-center w-10 h-10 rounded-full bg-surface-card text-ink hover:bg-secondary-bg transition-colors"
            aria-label="Tìm kiếm"
          >
            <Search className="w-5 h-5" />
          </Link>
        </div>

        {/* Right cluster */}
        <div className="flex items-center gap-2 shrink-0">
          {!mounted || isLoading ? (
            <div className="flex items-center gap-2" aria-hidden>
              <div className="hidden sm:block w-[88px] h-10 rounded-full bg-surface-card animate-pulse" />
              <div className="w-10 h-10 rounded-full bg-surface-card animate-pulse" />
            </div>
          ) : isAuthenticated ? (
            <>
              {user?.role === 'ADMIN' ? (
                <Link
                  href="/admin"
                  className="hidden md:inline-flex items-center gap-1.5 btn-pin-primary !rounded-full !py-2 !px-4 text-sm"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Quản trị
                </Link>
              ) : (
                <Link href="/bookings" className="hidden md:inline-flex px-3 py-2 text-ink font-semibold text-[15px] hover:bg-surface-card rounded-full transition-colors">
                  Đơn đặt
                </Link>
              )}

              {/* Notifications — hidden for admin (admin area only) */}
              {user?.role !== 'ADMIN' && <NotificationBell />}

              {/* Avatar + menu */}
              <div className="relative" ref={userMenuRef}>
                <ActionButton
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  className="rounded-full hover:opacity-90 transition-opacity"
                  aria-label="Tài khoản"
                >
                  <AfAvatar name={label || 'Tài khoản'} src={avatarSrc || undefined} initials={initials} size={40} color="var(--ink)" />
                </ActionButton>
                {userMenuOpen && (
                  <div className="absolute right-0 mt-2 w-60 bg-canvas rounded-[16px] py-2 z-50 border border-hairline shadow-[0_16px_40px_-8px_rgba(0,0,0,0.18)]">
                    <div className="px-4 py-3 border-b border-hairline-soft">
                      <p className="text-sm font-bold text-ink truncate">{user?.email}</p>
                      <p className="text-xs text-mute mt-0.5">{user?.role}</p>
                    </div>
                    <Link href="/profile" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-ink hover:bg-surface-card text-sm font-semibold">
                      <User className="w-4 h-4" /> Hồ sơ
                    </Link>
                    {user?.role === 'ADMIN' ? (
                      <Link href="/admin" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-ink hover:bg-surface-card text-sm font-semibold">
                        <ShieldCheck className="w-4 h-4" /> Khu vực quản trị
                      </Link>
                    ) : (
                      <>
                        <Link href="/dashboard" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-ink hover:bg-surface-card text-sm font-semibold">
                          <LayoutDashboard className="w-4 h-4" /> Bảng điều khiển
                        </Link>
                        {(user?.role === 'BRAND' || user?.role === 'KOL') && (
                          <Link href="/wallet" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-ink hover:bg-surface-card text-sm font-semibold">
                            <Wallet className="w-4 h-4" /> Ví của tôi
                          </Link>
                        )}
                      </>
                    )}
                    {user?.role === 'BRAND' && (
                      <>
                        <Link href="/products/manage" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-ink hover:bg-surface-card text-sm font-semibold">
                          <Megaphone className="w-4 h-4" /> Tin đăng của tôi
                        </Link>
                        <Link href="/brand-analytics" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-ink hover:bg-surface-card text-sm font-semibold">
                          <BarChart2 className="w-4 h-4" /> Analytics
                        </Link>
                      </>
                    )}
                    {user?.role === 'KOL' && (
                      <>
                        <Link href="/applications/mine" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-ink hover:bg-surface-card text-sm font-semibold">
                          <ClipboardList className="w-4 h-4" /> Ứng tuyển của tôi
                        </Link>
                        <Link href="/kol-dashboard/me" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-ink hover:bg-surface-card text-sm font-semibold">
                          <Settings className="w-4 h-4" /> Trang quản lý KOL
                        </Link>
                        <Link href="/kol-dashboard/wallet" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-ink hover:bg-surface-card text-sm font-semibold">
                          <Wallet className="w-4 h-4" /> Ví của tôi
                        </Link>
                        <Link href="/kol-dashboard/analytics" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-ink hover:bg-surface-card text-sm font-semibold">
                          <BarChart2 className="w-4 h-4" /> Analytics
                        </Link>
                        <Link href="/kol-dashboard/media-kit" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-ink hover:bg-surface-card text-sm font-semibold">
                          <FileText className="w-4 h-4" /> Media Kit
                        </Link>
                      </>
                    )}
                    <div className="border-t border-hairline-soft mt-1 pt-1">
                      {(user?.role === 'KOL' || user?.role === 'BRAND') && (
                        <Link href="/account" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-ink hover:bg-surface-card text-sm font-semibold">
                          <Settings className="w-4 h-4" /> Tài khoản
                        </Link>
                      )}
                      <ActionButton onClick={handleLogout} className="w-full flex items-center gap-2 px-4 py-2.5 text-ink hover:bg-surface-card text-sm font-semibold text-left">
                        <LogOut className="w-4 h-4" /> Đăng xuất
                      </ActionButton>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <span className="hidden sm:inline-flex">
                <AfButton asChild size="lg" variant="secondary">
                  <Link href="/auth/login">Đăng nhập</Link>
                </AfButton>
              </span>
              <AfButton asChild size="lg" variant="accent" className="kol-action">
                <Link href="/auth/register">Đăng ký</Link>
              </AfButton>
            </>
          )}

          {/* Mobile menu toggle */}
          <ActionButton
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden grid place-items-center w-10 h-10 rounded-full text-ink hover:bg-surface-card transition-colors"
            aria-label="Menu"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </ActionButton>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-hairline bg-canvas">
          <nav className="flex flex-col p-3">
            <Link href="/discover" onClick={() => setMobileMenuOpen(false)} className="px-4 py-3 text-ink font-semibold rounded-full hover:bg-surface-card">
              Khám phá
            </Link>
            <Link href="/discover?view=table" onClick={() => setMobileMenuOpen(false)} className="px-4 py-3 text-ink font-semibold rounded-full hover:bg-surface-card">
              Hồ sơ KOL
            </Link>
            <Link href="/products" onClick={() => setMobileMenuOpen(false)} className="px-4 py-3 text-ink font-semibold rounded-full hover:bg-surface-card">
              Chiến dịch
            </Link>
            <Link href="/ai-assistant" onClick={() => setMobileMenuOpen(false)} className="px-4 py-3 text-ink font-semibold rounded-full hover:bg-surface-card flex items-center gap-2">
              <Bot className="w-4 h-4" /> AI KOL
            </Link>
            {!mounted || isLoading ? null : isAuthenticated ? (
              <>
                {user?.role === 'ADMIN' ? (
                  <Link href="/admin" onClick={() => setMobileMenuOpen(false)} className="px-4 py-3 text-on-dark font-semibold rounded-full bg-pin-red flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4" /> Khu vực quản trị
                  </Link>
                ) : (
                  <>
                    <Link href="/bookings" onClick={() => setMobileMenuOpen(false)} className="px-4 py-3 text-ink font-semibold rounded-full hover:bg-surface-card">
                      Đơn đặt
                    </Link>
                    <Link href="/dashboard" onClick={() => setMobileMenuOpen(false)} className="px-4 py-3 text-ink font-semibold rounded-full hover:bg-surface-card">
                      Bảng điều khiển
                    </Link>
                    {(user?.role === 'BRAND' || user?.role === 'KOL') && (
                      <Link href="/wallet" onClick={() => setMobileMenuOpen(false)} className="px-4 py-3 text-ink font-semibold rounded-full hover:bg-surface-card flex items-center gap-2">
                        <Wallet className="w-4 h-4" /> Ví của tôi
                      </Link>
                    )}
                  </>
                )}
                <ActionButton onClick={handleLogout} className="text-left px-4 py-3 text-ink font-semibold rounded-full hover:bg-surface-card flex items-center gap-2">
                  <LogOut className="w-4 h-4" /> Đăng xuất
                </ActionButton>
              </>
            ) : (
              <div className="flex gap-2 mt-2">
                <Link href="/auth/login" onClick={() => setMobileMenuOpen(false)} className="flex-1 btn-pin-secondary !rounded-full">
                  Đăng nhập
                </Link>
                <Link href="/auth/register" onClick={() => setMobileMenuOpen(false)} className="flex-1 btn-pin-primary !rounded-full">
                  Đăng ký
                </Link>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
    </>
  );
}
