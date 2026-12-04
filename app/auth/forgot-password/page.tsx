'use client';

import { ActionButton, TextField } from '@/components/aster-controls';
import { useState } from 'react';
import Link from 'next/link';
import { Mail, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { authApi } from '@/lib/api/auth';
import { authErrorMessage } from '@/lib/auth/error-messages';
import { AfSpinner } from '@fangxinyan/aster-ui/core';

const RESEND_COOLDOWN_SECONDS = 60;

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [cooldown, setCooldown] = useState(0);

  function validateEmail(value: string): string {
    if (!value.trim()) return 'Vui lòng nhập email.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) return 'Email không đúng định dạng.';
    return '';
  }

  function startCooldown() {
    setCooldown(RESEND_COOLDOWN_SECONDS);
    const timer = setInterval(() => {
      setCooldown((c) => {
        if (c <= 1) {
          clearInterval(timer);
          return 0;
        }
        return c - 1;
      });
    }, 1000);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const target = email.trim();
    const eErr = validateEmail(target);
    setEmailError(eErr);
    if (eErr) return;
    setIsLoading(true);
    try {
      await authApi.forgotPassword({ email: target });
      setSubmitted(true);
      startCooldown();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }

  return (
    // No height cap and nothing clipped: min-h-[100dvh] is exactly one viewport while
    // the form (about 360px) and the "email sent" card (about 560px) fits, so in that case the page does not scroll. When the card really is
    // taller (a long error, a narrow window, landscape phone) the root grows past the
    // viewport and the page scrolls instead of cutting the card off.
    <div className="min-h-[100dvh] bg-surface-soft flex items-center justify-center p-4">
      <div className="relative w-full max-w-[440px]">
        <div className="text-center mb-6">
          <Link href="/" className="inline-flex items-center gap-2">
            <span className="grid place-items-center w-10 h-10 rounded-full bg-pin-red text-on-dark font-extrabold text-lg">K</span>
            <span className="font-display font-extrabold text-2xl text-pin-red tracking-tight">KOL Hub</span>
          </Link>
        </div>

        <div className="bg-canvas rounded-[2rem] p-8 shadow-[0_16px_40px_-8px_rgba(0,0,0,0.18)]">
          {submitted ? (
            <div className="text-center">
              <div className="grid place-items-center w-16 h-16 rounded-full bg-surface-card mx-auto mb-5">
                <Mail className="w-8 h-8 text-pin-red" />
              </div>

              <h1 className="font-display font-bold text-ink text-[22px] tracking-tight mb-2">
                Kiểm tra hộp thư của bạn
              </h1>

              <p className="text-mute text-sm leading-relaxed mb-1">
                Nếu tài khoản tồn tại, chúng tôi đã gửi liên kết đặt lại mật khẩu tới
              </p>
              <p className="font-bold text-ink text-sm mb-4">{email.trim()}</p>
              <p className="text-mute text-sm leading-relaxed mb-6">
                Nhấn vào đường dẫn trong email để tạo mật khẩu mới. Liên kết sẽ hết hạn sau một thời gian.
              </p>

              <div className="p-4 rounded-xl bg-surface-card text-xs text-mute leading-relaxed mb-6">
                Không thấy email? Hãy kiểm tra thư mục <span className="font-bold text-ink">Thư rác</span>, hoặc gửi lại bên dưới.
              </div>

              <div className="mb-5 flex items-center justify-center gap-2 text-sm font-semibold text-[color:var(--success-deep)]">
                <CheckCircle2 className="w-4 h-4" />
                Đã gửi email đặt lại mật khẩu.
              </div>

              <form onSubmit={handleSubmit} className="space-y-3 mb-5">
                {error && (
                  <p className="text-sm font-semibold text-pin-red text-left">{error}</p>
                )}
                <ActionButton
                  type="submit"
                  disabled={isLoading || cooldown > 0}
                  variant="secondary" className="w-full"
                >
                  {isLoading && <AfSpinner size={16} />}
                  {cooldown > 0 ? `Gửi lại sau ${cooldown}s` : 'Gửi lại email'}
                </ActionButton>
              </form>

              <Link
                href="/auth/login"
                className="inline-flex items-center gap-2 text-sm font-bold text-ink hover:text-pin-red"
              >
                <ArrowLeft className="w-4 h-4" />
                Quay lại đăng nhập
              </Link>
            </div>
          ) : (
            <>
              <h1 className="font-display font-bold text-ink text-[22px] tracking-tight">
                Quên mật khẩu?
              </h1>
              <p className="text-mute text-sm mt-1 mb-6">
                Nhập email đăng ký — chúng tôi sẽ gửi liên kết để đặt lại mật khẩu.
              </p>

              {/* noValidate: email format errors are shown inline below the field, not as a browser tooltip. */}
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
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
                  <label htmlFor="forgot-email" className="block text-sm font-bold text-ink mb-2">
                    Email
                  </label>
                  <TextField
                    id="forgot-email"
                    type="email"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); if (emailError) setEmailError(''); }}
                    onBlur={() => { if (email.trim()) setEmailError(validateEmail(email)); }}
                    required
                    aria-invalid={emailError ? true : undefined}
                    aria-describedby={emailError ? 'forgot-email-error' : undefined}
                    placeholder="ban@email.com"
                    className={`pin-input${emailError ? ' border-red-500' : ''}`}
                    autoComplete="email"
                  />
                  {emailError && <p id="forgot-email-error" className="text-xs text-red-600 mt-1">{emailError}</p>}
                </div>

                <ActionButton
                  type="submit"
                  disabled={isLoading}
                  variant="accent" className="w-full"
                >
                  {isLoading && <AfSpinner size={16} />}
                  {isLoading ? 'Đang gửi…' : 'Gửi liên kết đặt lại'}
                </ActionButton>
              </form>

              <div className="mt-6 pt-6 border-t border-hairline-soft text-center">
                <Link
                  href="/auth/login"
                  className="inline-flex items-center gap-2 text-sm font-bold text-ink hover:text-pin-red"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Quay lại đăng nhập
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
