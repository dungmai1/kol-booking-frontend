'use client';

import { useParams } from 'next/navigation';
import { Header } from '@/components/header';
import { MediaImage } from '@/components/media-image';
import { getKolCard } from '@/lib/kol-navigation-preview';

export default function KolProfileLoading() {
  const { id } = useParams<{ id: string }>();
  const card = getKolCard(id);
  return <>
    <Header />
    <main aria-busy="true" aria-label="Đang tải hồ sơ KOL" className="min-h-screen bg-surface-soft">
      <section className="mx-auto max-w-[1280px] px-4 sm:px-6 pt-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5">
          <div className="relative aspect-[4/5] rounded-[2rem] overflow-hidden bg-secondary-bg">
            {card && <MediaImage src={card.avatarUrl} alt={card.displayName} className="absolute inset-0 w-full h-full object-cover" fallback={<span aria-hidden="true" className="absolute inset-0 grid place-items-center text-[120px] font-extrabold text-mute">{card.displayName[0]}</span>} />}
          </div>
        </div>
        <div className="lg:col-span-7 lg:pl-4">
          {card ? <><h1 className="font-display font-extrabold text-ink text-[44px] lg:text-[56px] tracking-[-1.2px] leading-[1.05]">{card.displayName}</h1><p className="mt-3 text-sm font-semibold text-mute">{[card.city, card.country].filter(Boolean).join(', ')}</p></> : <div className="h-12 w-2/3 rounded-md bg-secondary-bg" />}
          <div aria-hidden="true" className="mt-6 max-w-xl space-y-3 motion-safe:animate-pulse"><div className="h-3 rounded-full bg-secondary-bg" /><div className="h-3 w-3/4 rounded-full bg-secondary-bg" /></div>
        </div>
      </section>
    </main>
  </>;
}
