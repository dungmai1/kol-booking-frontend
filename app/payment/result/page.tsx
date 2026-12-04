'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, XCircle, ArrowRight, ReceiptText } from 'lucide-react';
import { Header } from '@/components/header';
import { PageLoader } from '@/components/page-state';

/**
 * Landing page the VNPay `Return` callback redirects the browser to after the
 * gateway settles a payment. The IPN (server-to-server) is the authoritative
 * settlement; this page only reflects the outcome the gateway reported.
 *
 *   /payment/result?success=true&bookingId=123&code=00
 */
function PaymentResultBody() {
  const params = useSearchParams();
  const success = params.get('success') === 'true';
  const bookingId = params.get('bookingId');
  const code = params.get('code');

  return (
    <main className="flex-1 w-full max-w-[560px] mx-auto px-4 py-12 md:py-20">
      <div className="pin-card p-8 md:p-10 text-center">
        {success ? (
          <>
            <div className="w-16 h-16 rounded-full bg-[var(--success-pale)] grid place-items-center mx-auto mb-5">
              <CheckCircle2 className="w-9 h-9 text-[var(--success-deep)]" />
            </div>
            <h1 className="font-display font-extrabold text-2xl text-ink mb-2">
              Thanh toán thành công!
            </h1>
            <p className="text-sm text-mute leading-relaxed mb-7">
              Giao dịch đã được ghi nhận. Tiền giữ trong escrow; khi bạn nghiệm thu nội dung KOL, hệ thống tự
              giải ngân cho KOL và trích phí nền tảng.
            </p>
          </>
        ) : (
          <>
            <div className="w-16 h-16 rounded-full bg-pin-red/10 grid place-items-center mx-auto mb-5">
              <XCircle className="w-9 h-9 text-pin-red" />
            </div>
            <h1 className="font-display font-extrabold text-2xl text-ink mb-2">
              Thanh toán không thành công
            </h1>
            <p className="text-sm text-mute leading-relaxed mb-2">
              Giao dịch chưa hoàn tất hoặc đã bị huỷ. Bạn có thể thử lại từ trang đơn.
            </p>
            {code && (
              <p className="text-xs text-mute mb-7">
                Mã phản hồi cổng thanh toán: <span className="font-mono font-semibold text-ink">{code}</span>
              </p>
            )}
          </>
        )}

        <div className="flex flex-col gap-3">
          {bookingId ? (
            <Link href={`/bookings/${bookingId}`} className="btn-pin-primary justify-center">
              <ReceiptText className="w-4 h-4" />
              Xem chi tiết đơn #{bookingId}
            </Link>
          ) : (
            <Link href="/bookings" className="btn-pin-primary justify-center">
              Về danh sách đơn
              <ArrowRight className="w-4 h-4" />
            </Link>
          )}
          {!success && bookingId && (
            <Link
              href={`/bookings/${bookingId}/payment`}
              className="text-sm font-bold text-ink hover:text-pin-red"
            >
              Thử thanh toán lại
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}

export default function PaymentResultPage() {
  return (
    // Header plus one status card fill the viewport and nothing scrolls; when the card really is
    // taller (about 380px of card plus 160px of page padding, so a landscape phone) the root
    // grows past 100dvh and the page scrolls rather than clipping the card.
    <div className="min-h-[100dvh] flex flex-col bg-canvas">
      <Header />
      <Suspense
        fallback={
          <PageLoader />
        }
      >
        <PaymentResultBody />
      </Suspense>
    </div>
  );
}
