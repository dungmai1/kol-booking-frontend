'use client';

import { AfTag } from '@fangxinyan/aster-ui/core';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Header } from '@/components/header';
import { BrandProfileGateBanner } from '@/components/brand-profile-gate-banner';
import { ProductForm } from '@/components/product-form';
import { productsApi } from '@/lib/api/products';
import { ApiError } from '@/lib/api/client';
import { useBrandProfileGate } from '@/lib/hooks/use-brand-profile-gate';
import type { ProductCreateRequest } from '@/lib/api/types';
import { PageLoader } from '@/components/page-state';

export default function NewProductPage() {
  const router = useRouter();
  const { isReady, canProceed, status, loadError } = useBrandProfileGate({
    loginRedirect: '/auth/login?redirect=/products/new',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(payload: ProductCreateRequest) {
    if (!canProceed) return;
    setSubmitting(true);
    setError('');
    try {
      const created = await productsApi.create(payload);
      router.push(`/products/${created.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Đăng sản phẩm thất bại. Vui lòng thử lại.');
      setSubmitting(false);
    }
  }

  if (!isReady) {
    return (
      <div className="min-h-screen bg-surface-soft">
        <Header />
        <PageLoader />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-surface-soft">
        <Header />
        <main className="mx-auto max-w-[760px] px-4 py-16 text-center">
          <p className="text-pin-red font-bold mb-4">{loadError}</p>
          <Link href="/profile" className="btn-pin-secondary">
            Đến hồ sơ Brand
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface-soft">
      <Header />
      <main className="mx-auto max-w-[760px] px-4 sm:px-6 py-8">
        <Link href="/products/manage" className="flex w-fit items-center gap-1.5 text-sm text-mute hover:text-ink mb-5">
          <ArrowLeft className="w-4 h-4" />
          Tin của tôi
        </Link>
        <AfTag tone="accent" shape="pill" size="md" className="font-bold uppercase tracking-wider">
          Chiến dịch mới
        </AfTag>
        <h1 className="mt-3 font-display font-extrabold text-3xl md:text-[40px] leading-tight tracking-tight text-ink mb-2">Đăng sản phẩm</h1>
        <p className="text-mute mb-8">Tạo tin tuyển KOL để các nhà sáng tạo có thể ứng tuyển. Hoàn thành 4 bước bên dưới.</p>

        <BrandProfileGateBanner status={status} />

        <div>
          <ProductForm
            submitLabel="Đăng tin"
            submitting={submitting}
            error={error}
            onSubmit={handleSubmit}
            onCancel={() => router.push('/products/manage')}
            disabled={!canProceed}
          />
        </div>
      </main>
    </div>
  );
}
