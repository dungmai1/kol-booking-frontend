'use client';

import { AfSegmented } from '@fangxinyan/aster-ui/core';
import { ActionButton } from '@/components/aster-controls';
import { Header } from '@/components/header';
import { Star, CheckCircle2, Users, TrendingUp, MapPin, Calendar, MessageSquare, Heart, ArrowLeft, Link as LinkIcon } from 'lucide-react';
import { useState, useEffect, use } from 'react';
import Link from 'next/link';
import { kolApi } from '@/lib/api/kol';
import { brandApi } from '@/lib/api/brand';
import { reviewsApi } from '@/lib/api/reviews';
import { useAuth } from '@/contexts/AuthContext';
import type { KolPublicResponse, ReviewResponse } from '@/lib/api/types';
import { BookingFormDialog } from '@/components/booking-form';
import { PortfolioItemCard } from '@/components/portfolio-item-card';
import { ReviewAuthorLink } from '@/components/review-author-link';
import { MediaImage } from '@/components/media-image';
import { PageLoader } from '@/components/page-state';

const tabLabels: Record<string, string> = {
  overview: 'Tổng quan',
  reviews: 'Nhận xét',
  portfolio: 'Portfolio',
};

export default function KOLProfileDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: slug } = use(params);
  const { user, isAuthenticated } = useAuth();

  const [profile, setProfile] = useState<KolPublicResponse | null>(null);
  const [reviews, setReviews] = useState<ReviewResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [favoriteLoading, setFavoriteLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'reviews' | 'portfolio'>('overview');

  useEffect(() => {
    kolApi.getPublicProfile(slug)
      .then(async (p) => {
        setProfile(p);
        try {
          const r = await reviewsApi.getByUser(p.userId, 0, 50);
          setReviews(r.content);
        } catch {}
      })
      .catch(() => setNotFound(true))
      .finally(() => setIsLoading(false));
  }, [slug]);

  async function handleFavorite() {
    if (!profile) return;
    setFavoriteLoading(true);
    try {
      if (isFavorite) {
        await brandApi.removeFavorite(profile.id);
      } else {
        await brandApi.addFavorite(profile.id);
      }
      setIsFavorite(!isFavorite);
    } catch {}
    setFavoriteLoading(false);
  }

  if (isLoading) {
    return (
      <>
        <Header />
        <PageLoader fullScreen />
      </>
    );
  }

  if (notFound || !profile) {
    return (
      <>
        <Header />
        <div className="min-h-screen flex items-center justify-center bg-surface-card">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-ink mb-2">Không tìm thấy KOL</h1>
            <p className="text-mute mb-6">Hồ sơ bạn đang tìm không tồn tại.</p>
            <Link href="/discover?view=table" className="text-pin-red hover:text-pin-red-pressed font-medium">
              Quay lại danh sách KOL
            </Link>
          </div>
        </div>
      </>
    );
  }

  const maxFollower = profile.channels.length
    ? Math.max(...profile.channels.map(c => c.followerCount))
    : 0;
  const minPrice = profile.pricingPackages.length
    ? Math.min(...profile.pricingPackages.map(p => p.price))
    : undefined;
  const ratingBreakdown = [5, 4, 3, 2, 1].map(r => ({
    rating: r,
    count: reviews.filter(rv => rv.rating === r).length,
  }));

  const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });

  return (
    <>
      <Header />
      <div className="min-h-screen bg-surface-card">
        {/* Hero */}
        <div className="bg-surface-dark py-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <Link href="/discover?view=table" className="inline-flex items-center gap-2 text-on-dark hover:text-brand-red mb-6 transition-colors">
              <ArrowLeft className="w-5 h-5" />
              Quay lại danh sách
            </Link>

            <div className="flex flex-col md:flex-row gap-8 items-start">
              <div className="relative">
                <MediaImage
                  src={profile.avatarUrl}
                  alt={profile.displayName}
                  className="w-40 h-40 rounded-full border-4 border-canvas object-cover shadow-xl"
                  fallback={(
                    <div aria-hidden="true" className="w-40 h-40 rounded-full border-4 border-canvas bg-white/20 flex items-center justify-center text-5xl font-bold text-on-dark">
                      {profile.displayName[0]}
                    </div>
                  )}
                />
                {profile.status === 'APPROVED' && (
                  <div className="absolute bottom-0 right-0 bg-pin-red text-on-dark rounded-full p-3 border-4 border-canvas">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                )}
              </div>

              <div className="flex-1 text-on-dark">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <h1 className="text-4xl font-bold mb-1">{profile.displayName}</h1>
                    {(profile.city || profile.country) && (
                      <p className="text-on-dark/85 flex items-center gap-1">
                        <MapPin className="w-4 h-4" />
                        {[profile.city, profile.country].filter(Boolean).join(', ')}
                      </p>
                    )}
                  </div>
                  {isAuthenticated && user?.role === 'BRAND' && (
                    <ActionButton
                      onClick={handleFavorite}
                      disabled={favoriteLoading}
                      className="p-3 hover:bg-white/20 rounded-full transition-colors disabled:opacity-50"
                    >
                      <Heart className={`w-8 h-8 ${isFavorite ? 'fill-red-400 text-red-400' : ''}`} />
                    </ActionButton>
                  )}
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div>
                    <p className="text-on-dark/85 text-sm mb-1">Người theo dõi</p>
                    <p className="text-2xl font-bold">
                      {maxFollower >= 1_000_000
                        ? `${(maxFollower / 1_000_000).toFixed(1)}M`
                        : `${(maxFollower / 1_000).toFixed(0)}K`}
                    </p>
                  </div>
                  <div>
                    <p className="text-on-dark/85 text-sm mb-1">Đánh giá</p>
                    <p className="text-2xl font-bold">{profile.avgRating > 0 ? profile.avgRating.toFixed(1) : 'Mới'}</p>
                  </div>
                  <div>
                    <p className="text-on-dark/85 text-sm mb-1">Nhận xét</p>
                    <p className="text-2xl font-bold">{profile.reviewCount}</p>
                  </div>
                  {minPrice !== undefined && (
                    <div>
                      <p className="text-on-dark/85 text-sm mb-1">Giá từ</p>
                      <p className="text-lg font-bold">{vnd.format(minPrice)}</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Main */}
            <div className="lg:col-span-2 space-y-6">
              {profile.bio && (
                <div className="bg-canvas rounded-lg kol-surface p-6">
                  <h2 className="text-xl font-bold text-ink mb-3">Giới thiệu</h2>
                  <p className="text-body leading-relaxed">{profile.bio}</p>
                </div>
              )}

              <div className="bg-canvas rounded-lg kol-surface overflow-hidden">
                <div className="border-b border-hairline px-4 pt-2">
                  <AfSegmented
                    variant="underline"
                    size="lg"
                    block
                    aria-label="Nội dung hồ sơ"
                    value={activeTab}
                    onChange={(tab) => setActiveTab(tab as typeof activeTab)}
                    options={(['overview', 'reviews', 'portfolio'] as const).map((tab) => ({ value: tab, label: tabLabels[tab] }))}
                  />
                </div>

                <div className="p-6">
                  {activeTab === 'overview' && (
                    <div className="space-y-6">
                      {profile.channels.length > 0 && (
                        <div>
                          <h3 className="text-lg font-bold text-ink mb-4">Kênh mạng xã hội</h3>
                          <div className="space-y-3">
                            {profile.channels.map(ch => (
                              <div key={ch.id} className="flex items-center justify-between bg-surface-card rounded-lg p-3">
                                <div>
                                  <span className="font-medium text-ink">{ch.platform}</span>
                                  <span className="text-mute ml-2">@{ch.username}</span>
                                </div>
                                <div className="text-right text-sm text-mute">
                                  <span className="font-semibold text-ink">
                                    {ch.followerCount >= 1_000_000
                                      ? `${(ch.followerCount / 1_000_000).toFixed(1)}M`
                                      : `${(ch.followerCount / 1_000).toFixed(0)}K`}
                                  </span>
                                  <span className="ml-2">{ch.engagementRate}% ER</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {profile.pricingPackages.length > 0 && (
                        <div>
                          <h3 className="text-lg font-bold text-ink mb-4">Bảng giá</h3>
                          <div className="grid grid-cols-2 gap-3">
                            {profile.pricingPackages.map(pkg => (
                              <div key={pkg.id} className="border-2 border-pin-red/15 rounded-lg p-4">
                                <p className="text-xs text-mute mb-1">{pkg.type} — {pkg.platform}</p>
                                <p className="text-xl font-bold text-pin-red">{vnd.format(pkg.price)}</p>
                                {pkg.description && <p className="text-sm text-mute mt-1">{pkg.description}</p>}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'reviews' && (
                    <div className="kol-stagger space-y-4">
                      {reviews.length > 0 ? reviews.map(review => (
                        <div key={review.id} className="border border-hairline rounded-lg p-4">
                          <div className="flex items-start justify-between mb-2">
                            <div>
                              <ReviewAuthorLink review={review} className="font-semibold text-ink hover:text-pin-red transition-colors" />
                              <p className="text-xs text-mute">
                                {new Date(review.createdAt).toLocaleDateString('vi-VN', { year: 'numeric', month: 'long', day: 'numeric' })}
                              </p>
                            </div>
                            <div className="flex items-center gap-0.5">
                              {Array.from({ length: 5 }).map((_, i) => (
                                <Star key={i} className={`w-4 h-4 ${i < review.rating ? 'fill-yellow-400 text-yellow-400' : 'text-stone'}`} />
                              ))}
                            </div>
                          </div>
                          <p className="text-body">{review.comment}</p>
                        </div>
                      )) : (
                        <p className="text-mute text-center py-8">Chưa có nhận xét nào</p>
                      )}
                    </div>
                  )}

                  {activeTab === 'portfolio' && (
                    <div>
                      {profile.portfolio.length > 0 ? (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          {profile.portfolio.map((item) => (
                            <PortfolioItemCard key={item.id} item={item} variant="compact" />
                          ))}
                        </div>
                      ) : (
                        <div className="text-center py-8">
                          <LinkIcon className="w-12 h-12 text-stone mx-auto mb-4" />
                          <p className="text-mute">Chưa có portfolio</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Sidebar */}
            <div className="lg:col-span-1 space-y-6">
              {/* Rating summary */}
              <div className="bg-canvas rounded-lg kol-surface p-6 sticky top-20">
                <h3 className="font-bold text-ink mb-4">Tổng quan đánh giá</h3>
                <div className="flex items-center gap-4 mb-4">
                  <p className="text-4xl font-bold text-ink">
                    {profile.avgRating > 0 ? profile.avgRating.toFixed(1) : '—'}
                  </p>
                  <div>
                    <div className="flex gap-0.5">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star key={i} className={`w-5 h-5 ${i < Math.floor(profile.avgRating) ? 'fill-yellow-400 text-yellow-400' : 'text-stone'}`} />
                      ))}
                    </div>
                    <p className="text-sm text-mute mt-1">{profile.reviewCount} nhận xét</p>
                  </div>
                </div>
                <div className="space-y-2">
                  {ratingBreakdown.map(({ rating, count }) => (
                    <div key={rating} className="flex items-center gap-2">
                      <span className="text-sm text-mute w-6">{rating}★</span>
                      <div className="flex-1 bg-secondary-pressed rounded-full h-2 overflow-hidden">
                        <div
                          className="bg-yellow-400 h-full rounded-full"
                          style={{ width: `${profile.reviewCount > 0 ? (count / profile.reviewCount) * 100 : 0}%` }}
                        />
                      </div>
                      <span className="text-sm text-mute w-5 text-right">{count}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Actions */}
              <div className="bg-canvas rounded-lg kol-surface p-6 space-y-3">
                {isAuthenticated && user?.role === 'BRAND' && (
                  <BookingFormDialog
                    kolProfileId={profile.id}
                    kolName={profile.displayName}
                    defaultBudget={minPrice}
                    triggerLabel="Đặt ngay"
                  />
                )}
                <ActionButton className="w-full border-2 border-hairline text-body hover:bg-surface-card font-semibold py-3 rounded-lg transition-colors flex items-center justify-center gap-2">
                  <MessageSquare className="w-5 h-5" />
                  Gửi tin nhắn
                </ActionButton>
              </div>
            </div>
          </div>
        </div>
      </div>

    </>
  );
}
