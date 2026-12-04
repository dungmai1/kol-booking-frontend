'use client';

import { ActionButton, TextField } from '@/components/aster-controls';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { authApi } from '@/lib/api/auth';
import { authErrorMessage } from '@/lib/auth/error-messages';
import { Eye, EyeOff } from 'lucide-react';
import { AfSpinner } from '@fangxinyan/aster-ui/core';
import { PageLoader } from '@/components/page-state';

/**
 * Login — adapts the Pinterest `modal-card` (DESIGN.md §Components):
 * canvas surface, 32px radius, 32px padding, double-ring focus inputs,
 * Pinterest-red "Continue", and a soft cream scrim under the modal.
 */
function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const blockedNotice = searchParams.get('blocked') === '1';
  const redirects = searchParams.getAll('redirect');
  const returnToAssistant = redirects.length === 1 && redirects[0] === '/ai-assistant';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');

  function validateEmail(value: string): string {
    if (!value.trim()) return 'Vui lòng nhập email.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) return 'Email không đúng định dạng.';
    return '';
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const eErr = validateEmail(email);
    setEmailError(eErr);
    if (eErr) return;
    if (!password) return setError('Vui lòng nhập mật khẩu.');
    setIsLoading(true);
    try {
      const tokens = await login({ email, password });
      if (!tokens.emailVerified) {
        try {
          await authApi.resendVerification({ email: email.trim() });
        } catch {
          /* User can resend manually on check-email */
        }
        router.push('/auth/check-email?resent=login');
        return;
      }
      // router.refresh() clears Next.js client-side router cache so the
      // newly-authenticated user's data (profile images, personalised UI)
      // is fetched fresh instead of served from the previous session's cache.
      router.refresh();
      if (tokens.role === 'ADMIN') router.push('/admin');
      else if (tokens.role === 'KOL') router.push('/kol-dashboard/me');
      else if (tokens.role === 'BRAND' && returnToAssistant) router.push('/ai-assistant');
      else router.push('/dashboard');
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }

  return (
    // No height lock and no overflow clipping here: min-h-[100dvh] is exactly one viewport
    // while the form fits (it is about 570px tall without alerts, so that is the height below which
    // the page scrolls), so nothing scrolls at 1440x900/1280x720/390x844/360x640, and when
    // the content really is taller (e.g. the blocked-account + error alerts together on a
    // short window) the root grows and the page scrolls instead of cutting the form off.
    <div className="relative min-h-[100dvh] bg-surface-soft flex items-center justify-center p-4">
      {/* Decorative pin-board scrim — adds Pinterest atmosphere without an image. It is
          absolute inside the page, so it clips itself: its tiles never extend the
          document's scrollable area in either direction. */}
      <div className="pointer-events-none absolute inset-0 grid grid-cols-6 gap-2 p-4 opacity-50 overflow-hidden">
        {DECOR_TILES.map((t, i) => (
          <div
            key={i}
            className={`rounded-md ${t.ratio}`}
            style={{ background: t.bg, gridColumn: t.col, gridRow: t.row }}
          />
        ))}
      </div>

      <div className="relative w-full max-w-[440px]">
        {/* Brand mark */}
        <div className="text-center mb-6">
          <Link href="/" className="inline-flex items-center gap-2">
            <span className="grid place-items-center w-10 h-10 rounded-full bg-pin-red text-on-dark font-extrabold text-lg">K</span>
            <span className="font-display font-extrabold text-2xl text-pin-red tracking-tight">KOL Hub</span>
          </Link>
        </div>

        {/* Modal card — 32px radius, 32px padding, soft 16px ambient shadow */}
        <div className="bg-canvas rounded-[2rem] p-8 shadow-[0_16px_40px_-8px_rgba(0,0,0,0.18)]">
          <h1 className="font-display font-bold text-ink text-[22px] tracking-tight">
            Chào mừng trở lại
          </h1>
          <p className="text-mute text-sm mt-1 mb-6">
            Đăng nhập để tiếp tục đặt KOL cho chiến dịch.
          </p>

          {/* noValidate: email format errors are shown inline below the field, not as a browser tooltip. */}
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {blockedNotice && (
              <div
                role="alert"
                className="rounded-md px-4 py-3 text-sm font-bold"
                style={{ background: '#FEE2E2', color: 'var(--error)', border: '1px solid #FCA5A5' }}
              >
                Tài khoản của bạn đã bị cấm hoặc vô hiệu hóa. Vui lòng liên hệ hỗ trợ nếu cần trợ giúp.
              </div>
            )}
            {error && (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-md px-4 py-3 text-sm font-bold"
                style={{ background: '#FEE2E2', color: 'var(--error)', border: '1px solid #FCA5A5' }}
              >
                {error}
              </div>
            )}

            <div>
              <label htmlFor="login-email" className="block text-sm font-bold text-ink mb-2">Email</label>
              <TextField id="login-email" autoComplete="email"
                type="email"
                value={email}
                onChange={(e) => { setEmail(e.target.value); if (emailError) setEmailError(''); }}
                onBlur={() => { if (email.trim()) setEmailError(validateEmail(email)); }}
                required
                aria-invalid={emailError ? true : undefined}
                aria-describedby={emailError ? 'login-email-error' : undefined}
                placeholder="ban@email.com"
                className={`pin-input${emailError ? ' border-red-500' : ''}`}
              />
              {emailError && <p id="login-email-error" className="text-xs text-red-600 mt-1">{emailError}</p>}
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-bold text-ink mb-2">Mật khẩu</label>
              <div className="relative">
                <TextField id="login-password" autoComplete="current-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="••••••••"
                  className="pin-input pr-12"
                />
                <ActionButton
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 grid place-items-center w-9 h-9 rounded-full text-mute hover:text-ink hover:bg-surface-card transition-colors"
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </ActionButton>
              </div>
            </div>

            <div className="flex justify-end">
              <Link href="/auth/forgot-password" className="text-sm font-bold text-ink-soft hover:text-pin-red">
                Quên mật khẩu?
              </Link>
            </div>

            <ActionButton
              type="submit"
              disabled={isLoading}
              variant="accent" className="w-full"
            >
              {isLoading && <AfSpinner size={16} />}
              {isLoading ? 'Đang đăng nhập…' : 'Tiếp tục'}
            </ActionButton>
          </form>

          <div className="mt-6 pt-6 border-t border-hairline-soft text-center">
            <span className="text-sm text-mute">Chưa có tài khoản? </span>
            <Link href="/auth/register" className="text-sm font-bold text-ink hover:text-pin-red">
              Tạo tài khoản
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <PageLoader fullScreen />
      }
    >
      <LoginForm />
    </Suspense>
  );
}

const DECOR_TILES: Array<{ ratio: string; bg: string; col: string; row: string }> = [
  { ratio: 'aspect-[3/4]', bg: 'linear-gradient(160deg,#f6dccb,#d8a785)', col: '1 / span 1', row: '1 / span 2' },
  { ratio: 'aspect-square', bg: 'linear-gradient(150deg,#e9d5e6,#b287b3)', col: '1 / span 1', row: '3 / span 1' },
  { ratio: 'aspect-square', bg: 'linear-gradient(160deg,#d6e3dd,#82a193)', col: '1 / span 1', row: '4 / span 1' },
  { ratio: 'aspect-[3/4]', bg: 'linear-gradient(150deg,#f1d9c6,#c5825a)', col: '6 / span 1', row: '1 / span 2' },
  { ratio: 'aspect-square', bg: 'linear-gradient(140deg,#e3dccd,#a59b80)', col: '6 / span 1', row: '3 / span 1' },
  { ratio: 'aspect-[4/5]', bg: 'linear-gradient(150deg,#dde6df,#a3b9ac)', col: '6 / span 1', row: '4 / span 1' },
];
