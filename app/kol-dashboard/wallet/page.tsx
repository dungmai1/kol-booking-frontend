'use client';

import { MarketplaceModal } from '@/components/aster-modal';
import { ActionButton, TextField } from '@/components/aster-controls';
import { Header } from '@/components/header';
import { Wallet as WalletIcon, Banknote, ArrowDownToLine, ArrowUpFromLine, RefreshCw, AlertCircle, CheckCircle2, Clock, XCircle, ShieldCheck } from 'lucide-react';
import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { walletApi } from '@/lib/api/wallet';
import { withdrawalsApi } from '@/lib/api/withdrawals';
import { CurrencyInput } from '@/components/currency-input';
import { parsePriceDigits, validatePriceDigits } from '@/lib/currency-input';
import { useAuth } from '@/contexts/AuthContext';
import type {
  WalletResponse,
  WalletTransactionResponse,
  WithdrawResponse,
  TransactionType,
  WithdrawStatus,
} from '@/lib/api/types';
import { AfSpinner, AfTag } from '@fangxinyan/aster-ui/core';

const vnd = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

const txTypeLabel: Record<TransactionType, string> = {
  DEPOSIT: 'Nạp tiền',
  HOLD: 'Tạm giữ',
  RELEASE: 'Giải ngân',
  WITHDRAW: 'Rút tiền',
  REFUND: 'Hoàn tiền',
  FEE: 'Phí nền tảng',
};

const txTypeTone: Record<TransactionType, 'neutral' | 'info' | 'success' | 'warning' | 'accent'> = {
  DEPOSIT: 'success',
  RELEASE: 'success',
  REFUND: 'info',
  HOLD: 'warning',
  WITHDRAW: 'accent',
  FEE: 'neutral',
};

/** Credits add to the wallet (shown green, +); the rest are debits (−). */
const CREDIT_TYPES: ReadonlySet<TransactionType> = new Set<TransactionType>([
  'DEPOSIT',
  'RELEASE',
  'REFUND',
]);

const withdrawStatusMeta: Record<
  WithdrawStatus,
  { label: string; tone: 'warning' | 'accent' | 'success' | 'danger'; icon: typeof Clock }
> = {
  PENDING: {
    label: 'Chờ duyệt',
    tone: 'warning',
    icon: Clock,
  },
  APPROVED: {
    label: 'Đã duyệt',
    tone: 'accent',
    icon: ShieldCheck,
  },
  PAID: {
    label: 'Đã chi trả',
    tone: 'success',
    icon: CheckCircle2,
  },
  REJECTED: {
    label: 'Đã từ chối',
    tone: 'danger',
    icon: XCircle,
  },
};

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

interface WithdrawForm {
  open: boolean;
  amount: string;
  bankName: string;
  bankAccount: string;
  accountName: string;
  error: string;
  // per-field errors
  amountError: string;
  bankNameError: string;
  bankAccountError: string;
  accountNameError: string;
}

const EMPTY_FORM: WithdrawForm = {
  open: false,
  amount: '',
  bankName: '',
  bankAccount: '',
  accountName: '',
  error: '',
  amountError: '',
  bankNameError: '',
  bankAccountError: '',
  accountNameError: '',
};

export default function KolWalletPage() {
  const { user, isLoading: authLoading, isAuthenticated } = useAuth();
  const [wallet, setWallet] = useState<WalletResponse | null>(null);
  const [transactions, setTransactions] = useState<WalletTransactionResponse[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<WithdrawForm>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);

  const fetchAll = useCallback(async () => {
    setLoadError(null);
    try {
      const [wRes, tRes, wdRes] = await Promise.allSettled([
        walletApi.getMyWallet(),
        walletApi.getTransactions(0, 20),
        withdrawalsApi.getMyWithdrawals(0, 20),
      ]);
      if (wRes.status === 'fulfilled') {
        setWallet(wRes.value);
      } else if (wRes.reason) {
        setLoadError(
          wRes.reason instanceof Error ? wRes.reason.message : 'Không thể tải ví.',
        );
      }
      if (tRes.status === 'fulfilled') setTransactions(tRes.value.content);
      if (wdRes.status === 'fulfilled') setWithdrawals(wdRes.value.content);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated || !user) {
      setIsLoading(false);
      return;
    }
    if (user.role !== 'KOL' && user.role !== 'BRAND') {
      setIsLoading(false);
      return;
    }
    void fetchAll();
  }, [authLoading, isAuthenticated, user, fetchAll]);

  // ─── Withdraw field validators ─────────────────────────────────────────────

  function validateWithdrawAmount(v: string, balanceAvailable: number): string {
    const baseErr = validatePriceDigits(v, {
      required: true,
      min: 10_000,
      fieldLabel: 'Số tiền',
    });
    if (baseErr) return baseErr;
    const n = parsePriceDigits(v);
    if (n != null && n > balanceAvailable) {
      return `Số tiền vượt quá số dư khả dụng (${vnd.format(balanceAvailable)}).`;
    }
    return '';
  }

  function validateBankName(v: string): string {
    if (!v.trim()) return 'Vui lòng nhập tên ngân hàng.';
    if (v.trim().length < 2) return 'Tên ngân hàng phải có ít nhất 2 ký tự.';
    if (v.trim().length > 150) return 'Tên ngân hàng không được vượt quá 150 ký tự.';
    return '';
  }

  function validateBankAccount(v: string): string {
    if (!v.trim()) return 'Vui lòng nhập số tài khoản.';
    if (v.trim().length < 5) return 'Số tài khoản phải có ít nhất 5 ký tự.';
    if (v.trim().length > 50) return 'Số tài khoản không được vượt quá 50 ký tự.';
    if (!/^[0-9-]+$/.test(v.trim())) return 'Số tài khoản chỉ được chứa chữ số và dấu gạch ngang.';
    return '';
  }

  function validateAccountName(v: string): string {
    if (!v.trim()) return 'Vui lòng nhập tên chủ tài khoản.';
    if (v.trim().length < 2) return 'Tên chủ tài khoản phải có ít nhất 2 ký tự.';
    if (v.trim().length > 150) return 'Tên chủ tài khoản không được vượt quá 150 ký tự.';
    return '';
  }

  function openForm() {
    setForm({ ...EMPTY_FORM, open: true });
  }

  function closeForm() {
    if (submitting) return;
    setForm(EMPTY_FORM);
  }

  async function handleSubmitWithdraw(e: React.FormEvent) {
    e.preventDefault();
    const balanceAvailable = wallet?.balanceAvailable ?? 0;

    const aErr = validateWithdrawAmount(form.amount, balanceAvailable);
    const bnErr = validateBankName(form.bankName);
    const baErr = validateBankAccount(form.bankAccount);
    const anErr = validateAccountName(form.accountName);

    setForm((prev) => ({
      ...prev,
      amountError: aErr,
      bankNameError: bnErr,
      bankAccountError: baErr,
      accountNameError: anErr,
      error: '',
    }));

    if (aErr || bnErr || baErr || anErr) return;

    const amount = parsePriceDigits(form.amount);
    if (amount == null) return;
    setSubmitting(true);
    setForm((prev) => ({ ...prev, error: '' }));
    try {
      const created = await withdrawalsApi.create({
        amount,
        bankName: form.bankName.trim(),
        bankAccount: form.bankAccount.trim(),
        accountName: form.accountName.trim(),
      });
      setWithdrawals((prev) => [created, ...prev]);
      // Refresh wallet to reflect held balance
      try {
        const fresh = await walletApi.getMyWallet();
        setWallet(fresh);
      } catch {
        // non-fatal
      }
      setForm(EMPTY_FORM);
    } catch (err: unknown) {
      setForm((prev) => ({
        ...prev,
        error: err instanceof Error ? err.message : 'Tạo yêu cầu rút tiền thất bại.',
      }));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRefresh() {
    setIsRefreshing(true);
    await fetchAll();
  }

  // ─── Guards ────────────────────────────────────────────────────────────────
  if (authLoading || isLoading) {
    return (
      <>
        <Header />
        <main className="min-h-screen bg-surface-card">
          <div className="max-w-6xl mx-auto px-4 py-8">
            <div className="h-24 rounded-2xl bg-surface-card kol-shimmer mb-6" />
            <div className="h-40 rounded-2xl bg-surface-card kol-shimmer mb-6" />
            <div className="h-72 rounded-2xl bg-surface-card kol-shimmer" />
          </div>
        </main>
      </>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <>
        <Header />
        <main className="min-h-screen bg-surface-card flex items-center justify-center px-4">
          <div className="bg-canvas border border-hairline rounded-2xl p-8 max-w-md w-full text-center shadow-sm">
            <AlertCircle className="w-10 h-10 text-amber-500 mx-auto mb-3" />
            <h1 className="font-bold text-xl text-ink mb-2">Cần đăng nhập</h1>
            <p className="text-sm text-mute mb-5">
              Bạn cần đăng nhập để xem ví và rút tiền.
            </p>
            <Link
              href="/auth/login"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-ink text-on-dark text-sm font-semibold hover:bg-charcoal transition-colors"
            >
              Đăng nhập
            </Link>
          </div>
        </main>
      </>
    );
  }

  if (user.role !== 'KOL' && user.role !== 'BRAND') {
    return (
      <>
        <Header />
        <main className="min-h-screen bg-surface-card flex items-center justify-center px-4">
          <div className="bg-canvas border border-hairline rounded-2xl p-8 max-w-md w-full text-center shadow-sm">
            <ShieldCheck className="w-10 h-10 text-pin-red mx-auto mb-3" />
            <h1 className="font-bold text-xl text-ink mb-2">Không có quyền truy cập</h1>
            <p className="text-sm text-mute mb-5">
              Trang ví chỉ dành cho Brand và KOL. Tài khoản hiện tại của bạn là {user.role}.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-ink text-on-dark text-sm font-semibold hover:bg-charcoal transition-colors"
            >
              Về trang chủ
            </Link>
          </div>
        </main>
      </>
    );
  }

  const available = wallet?.balanceAvailable ?? 0;
  const held = wallet?.balanceHeld ?? 0;
  const total = available + held;
  const isBrand = user.role === 'BRAND';

  return (
    <>
      <Header />
      <main className="min-h-screen bg-surface-card">
        <div className="max-w-6xl mx-auto px-4 py-8">
          {/* ─── Header row ──────────────────────────────────────────────── */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <div>
              <h1 className="text-2xl md:text-3xl font-extrabold text-ink">
                {isBrand ? 'Ví Brand' : 'Ví KOL'}
              </h1>
              <p className="text-sm text-mute mt-1">
                {isBrand
                  ? 'Tiền hoàn từ booking (từ chối nội dung, v.v.) nằm ở số dư khả dụng. Rút ra ngân hàng qua yêu cầu bên dưới — admin xác nhận chuyển khoản thủ công.'
                  : 'Tiền từ booking hoàn tất được cộng vào ví tự động khi Brand nghiệm thu. Rút ra ngân hàng là bước riêng.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <ActionButton
                type="button"
                onClick={handleRefresh}
                disabled={isRefreshing}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-canvas border border-hairline text-sm font-semibold text-body hover:bg-surface-card transition-colors disabled:opacity-50"
              >
                {isRefreshing ? (
                  <AfSpinner size={16} />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                Làm mới
              </ActionButton>
              <ActionButton
                type="button"
                onClick={openForm}
                disabled={available <= 0}
                variant="primary"
              >
                <ArrowUpFromLine className="w-4 h-4" />
                Yêu cầu rút tiền
              </ActionButton>
            </div>
          </div>

          {loadError && (
            <div className="kol-alert kol-alert-danger mb-6 px-4 py-3 text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>{loadError}</span>
            </div>
          )}

          {/* ─── Balance cards ───────────────────────────────────────────── */}
          <div className="grid sm:grid-cols-3 gap-4 mb-8">
            <div className="bg-gradient-to-br from-pin-red to-pin-red-pressed rounded-2xl p-5 text-on-dark shadow-sm">
              <div className="flex items-center gap-2 mb-3 opacity-90">
                <WalletIcon className="w-4 h-4" />
                <span className="text-xs font-bold uppercase tracking-wide">
                  Khả dụng
                </span>
              </div>
              <p className="text-2xl md:text-3xl font-extrabold">
                {vnd.format(available)}
              </p>
              <p className="text-xs text-mute mt-2">
                {isBrand
                  ? 'Hoàn tiền và số dư có thể rút ra ngân hàng'
                  : 'Từ booking đã hoàn tất — rút được ngay'}
              </p>
            </div>

            <div className="bg-canvas border border-hairline rounded-2xl p-5 shadow-sm">
              <div className="flex items-center gap-2 mb-3 text-amber-600">
                <Clock className="w-4 h-4" />
                <span className="text-xs font-bold uppercase tracking-wide">
                  Đang giữ
                </span>
              </div>
              <p className="text-2xl md:text-3xl font-extrabold text-ink">
                {vnd.format(held)}
              </p>
              <p className="text-xs text-mute mt-2">
                {isBrand
                  ? 'Escrow các booking đang chạy hoặc yêu cầu rút đang chờ'
                  : 'Yêu cầu rút đang chờ admin chuyển khoản'}
              </p>
            </div>

            <div className="bg-canvas border border-hairline rounded-2xl p-5 shadow-sm">
              <div className="flex items-center gap-2 mb-3 text-mute">
                <Banknote className="w-4 h-4" />
                <span className="text-xs font-bold uppercase tracking-wide">
                  Tổng
                </span>
              </div>
              <p className="text-2xl md:text-3xl font-extrabold text-ink">
                {vnd.format(total)}
              </p>
              <p className="text-xs text-mute mt-2">
                Đơn vị: {wallet?.currency ?? 'VND'}
              </p>
            </div>
          </div>

          {/* ─── Two-column: transactions + withdrawals ──────────────────── */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Transactions */}
            <section className="bg-canvas border border-hairline rounded-2xl shadow-sm">
              <header className="px-5 py-4 border-b border-hairline-soft flex items-center gap-2">
                <ArrowDownToLine className="w-4 h-4 text-mute" />
                <h2 className="font-bold text-ink">Giao dịch gần đây</h2>
                <span className="ml-auto text-xs text-mute">
                  {transactions.length} mục
                </span>
              </header>
              {transactions.length === 0 ? (
                <div className="px-5 py-12 text-center text-sm text-mute">
                  Chưa có giao dịch nào.
                </div>
              ) : (
                <ul className="divide-y divide-hairline-soft">
                  {transactions.map((tx) => {
                    const isCredit = CREDIT_TYPES.has(tx.type);
                    return (
                      <li
                        key={tx.id}
                        className="px-5 py-3 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <AfTag tone={txTypeTone[tx.type]} shape="pill" size="sm" className="font-semibold">
                              {txTypeLabel[tx.type]}
                            </AfTag>
                            {tx.bookingId && (
                              <Link
                                href={`/bookings/${tx.bookingId}`}
                                className="text-xs text-pin-red hover:underline"
                              >
                                Đơn #{tx.bookingId}
                              </Link>
                            )}
                          </div>
                          {tx.note && (
                            <p className="text-sm text-body truncate">{tx.note}</p>
                          )}
                          <p className="text-xs text-mute mt-0.5">
                            {formatDateTime(tx.createdAt)}
                          </p>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p
                            className={`font-bold text-sm ${
                              isCredit ? 'text-emerald-600' : 'text-ink'
                            }`}
                          >
                            {isCredit ? '+' : '−'}
                            {vnd.format(Math.abs(tx.amount))}
                          </p>
                          <p className="text-[11px] text-mute mt-0.5">
                            Sau GD: {vnd.format(tx.balanceAfter)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Withdrawals */}
            <section className="bg-canvas border border-hairline rounded-2xl shadow-sm">
              <header className="px-5 py-4 border-b border-hairline-soft flex items-center gap-2">
                <ArrowUpFromLine className="w-4 h-4 text-mute" />
                <h2 className="font-bold text-ink">Yêu cầu rút tiền</h2>
                <span className="ml-auto text-xs text-mute">
                  {withdrawals.length} mục
                </span>
              </header>
              {withdrawals.length === 0 ? (
                <div className="px-5 py-12 text-center text-sm text-mute">
                  Chưa có yêu cầu rút tiền nào.
                </div>
              ) : (
                <ul className="divide-y divide-hairline-soft">
                  {withdrawals.map((wd) => {
                    const meta = withdrawStatusMeta[wd.status];
                    const StatusIcon = meta.icon;
                    return (
                      <li key={wd.id} className="px-5 py-3">
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-ink">
                              {vnd.format(wd.amount)}
                            </p>
                            <p className="text-xs text-mute mt-0.5">
                              {formatDateTime(wd.createdAt)}
                            </p>
                          </div>
                          <AfTag tone={meta.tone} shape="pill" size="sm" icon={<StatusIcon className="w-3 h-3" />} className="font-semibold">
                            {meta.label}
                          </AfTag>
                        </div>
                        <div className="text-xs text-mute space-y-0.5">
                          <p>
                            <span className="text-mute">Ngân hàng:</span>{' '}
                            <span className="font-medium text-ink">
                              {wd.bankName}
                            </span>
                          </p>
                          <p>
                            <span className="text-mute">STK:</span>{' '}
                            <span className="font-medium text-ink">
                              {wd.bankAccount}
                            </span>{' '}
                            • {wd.accountName}
                          </p>
                          {wd.rejectReason && (
                            <p className="text-red-600 mt-1">
                              Lý do từ chối: {wd.rejectReason}
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      </main>

      {/* ─── Withdraw modal ───────────────────────────────────────────── */}
      {form.open && (
        <MarketplaceModal labelledBy="withdraw-title" onClose={closeForm} className="max-w-[480px]">
          <div
            className="bg-canvas rounded-2xl shadow-xl w-full max-w-[480px] p-6"
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2
                  id="withdraw-title"
                  className="font-extrabold text-xl text-ink"
                >
                  Yêu cầu rút tiền
                </h2>
                <p className="text-sm text-mute mt-1">
                  Số dư khả dụng:{' '}
                  <span className="font-bold text-ink">
                    {vnd.format(available)}
                  </span>
                </p>
              </div>
              <ActionButton
                type="button"
                onClick={closeForm}
                disabled={submitting}
                className="grid place-items-center w-8 h-8 rounded-full text-ash hover:text-ink hover:bg-secondary-bg transition-colors disabled:opacity-40"
                aria-label="Đóng"
              >
                <XCircle className="w-5 h-5" />
              </ActionButton>
            </div>

            <form onSubmit={handleSubmitWithdraw} className="space-y-4">
              {/* Amount */}
              <div>
                <label className="text-xs uppercase tracking-wide text-mute font-bold mb-1.5 block">
                  Số tiền muốn rút <span className="text-red-500">*</span>
                </label>
                <CurrencyInput
                  autoFocus
                  value={form.amount}
                  onValueChange={(digits) =>
                    setForm((prev) => ({ ...prev, amount: digits, amountError: '', error: '' }))
                  }
                  onBlur={() =>
                    setForm((prev) => ({
                      ...prev,
                      amountError: validateWithdrawAmount(prev.amount, wallet?.balanceAvailable ?? 0),
                    }))
                  }
                  placeholder="VD: 1,000,000 (tối thiểu 10,000)"
                  disabled={submitting}
                  className={`w-full px-3 py-2.5 rounded-xl border focus:outline-none text-sm disabled:opacity-50 ${
                    form.amountError ? 'border-red-500 focus:border-red-500' : 'border-hairline focus:border-gray-900'
                  }`}
                />
                {form.amountError && (
                  <p className="text-xs text-red-600 mt-1">{form.amountError}</p>
                )}
              </div>

              {/* Bank name */}
              <div>
                <label className="text-xs uppercase tracking-wide text-mute font-bold mb-1.5 block">
                  Ngân hàng <span className="text-red-500">*</span>
                </label>
                <TextField
                  type="text"
                  placeholder="VD: Vietcombank"
                  value={form.bankName}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, bankName: e.target.value, bankNameError: '', error: '' }))
                  }
                  onBlur={() =>
                    setForm((prev) => ({
                      ...prev,
                      bankNameError: validateBankName(prev.bankName),
                    }))
                  }
                  disabled={submitting}
                  className={`w-full px-3 py-2.5 rounded-xl border focus:outline-none text-sm disabled:opacity-50 ${
                    form.bankNameError ? 'border-red-500 focus:border-red-500' : 'border-hairline focus:border-gray-900'
                  }`}
                />
                {form.bankNameError && (
                  <p className="text-xs text-red-600 mt-1">{form.bankNameError}</p>
                )}
              </div>

              {/* Bank account */}
              <div>
                <label className="text-xs uppercase tracking-wide text-mute font-bold mb-1.5 block">
                  Số tài khoản <span className="text-red-500">*</span>
                </label>
                <TextField
                  type="text"
                  placeholder="VD: 0123456789"
                  value={form.bankAccount}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      bankAccount: e.target.value,
                      bankAccountError: '',
                      error: '',
                    }))
                  }
                  onBlur={() =>
                    setForm((prev) => ({
                      ...prev,
                      bankAccountError: validateBankAccount(prev.bankAccount),
                    }))
                  }
                  disabled={submitting}
                  className={`w-full px-3 py-2.5 rounded-xl border focus:outline-none text-sm disabled:opacity-50 ${
                    form.bankAccountError ? 'border-red-500 focus:border-red-500' : 'border-hairline focus:border-gray-900'
                  }`}
                />
                {form.bankAccountError && (
                  <p className="text-xs text-red-600 mt-1">{form.bankAccountError}</p>
                )}
              </div>

              {/* Account name */}
              <div>
                <label className="text-xs uppercase tracking-wide text-mute font-bold mb-1.5 block">
                  Tên chủ tài khoản <span className="text-red-500">*</span>
                </label>
                <TextField
                  type="text"
                  placeholder="Họ và tên (không dấu)"
                  value={form.accountName}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      accountName: e.target.value,
                      accountNameError: '',
                      error: '',
                    }))
                  }
                  onBlur={() =>
                    setForm((prev) => ({
                      ...prev,
                      accountNameError: validateAccountName(prev.accountName),
                    }))
                  }
                  disabled={submitting}
                  className={`w-full px-3 py-2.5 rounded-xl border focus:outline-none text-sm disabled:opacity-50 ${
                    form.accountNameError ? 'border-red-500 focus:border-red-500' : 'border-hairline focus:border-gray-900'
                  }`}
                />
                {form.accountNameError && (
                  <p className="text-xs text-red-600 mt-1">{form.accountNameError}</p>
                )}
              </div>

              {form.error && (
                <p className="kol-alert kol-alert-danger text-sm px-3 py-2">
                  {form.error}
                </p>
              )}

              <p className="text-xs text-mute bg-surface-card border border-hairline rounded-xl px-3 py-2">
                {isBrand
                  ? 'Admin sẽ chuyển khoản thủ công sau khi nhận yêu cầu. Số tiền tạm giữ cho đến khi hoàn tất hoặc bị từ chối.'
                  : 'Tiền booking vào ví ngay khi Brand nghiệm thu (không cần admin duyệt). Rút ra ngân hàng là yêu cầu riêng — số tiền sẽ tạm giữ cho đến khi chuyển khoản xong.'}
              </p>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <ActionButton
                  type="button"
                  onClick={closeForm}
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl border border-hairline text-sm font-semibold text-body hover:bg-surface-card transition-colors disabled:opacity-50"
                >
                  Huỷ
                </ActionButton>
                <ActionButton
                  type="submit"
                  disabled={
                    submitting ||
                    !form.amount.trim() ||
                    !!form.amountError ||
                    !!form.bankNameError ||
                    !!form.bankAccountError ||
                    !!form.accountNameError
                  }
                  variant="primary"
                >
                  {submitting ? (
                    <AfSpinner size={16} />
                  ) : (
                    <ArrowUpFromLine className="w-4 h-4" />
                  )}
                  Gửi yêu cầu
                </ActionButton>
              </div>
            </form>
          </div>
        </MarketplaceModal>
      )}
    </>
  );
}
