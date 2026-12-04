'use client';

import { ActionButton, DropdownField, TextAreaField, TextField } from '@/components/aster-controls';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, Bot, ChevronDown, History, MessageSquarePlus, SendHorizontal, SlidersHorizontal, Sparkles, Trash2, UserRound } from 'lucide-react';
import { Header } from '@/components/header';
import { AfDrawer, AfRadio, AfSpinner, AfTag } from '@fangxinyan/aster-ui/core';
import { useAuth } from '@/contexts/AuthContext';
import {
  aiAssistantApi,
  type AiChatResponse,
  type AiKolMatch,
  type AiPublicCriteria,
  type AiSearchRequest,
  type KolRecommendationItem,
  type KolRecommendationPlatform,
  type KolSearchCriteria,
} from '@/lib/api/ai-assistant';
import { getCategoriesCached } from '@/lib/query/queries';
import type { CategoryResponse } from '@/lib/api/types';
import { formatMinPrice } from '@/lib/utils';
import { ApiError, getAuthSession, resolveMediaUrl } from '@/lib/api/client';
import { authApi } from '@/lib/api/auth';
import { brandApi } from '@/lib/api/brand';
import { conversationExpiresAt, isConversationExpired, MAX_CONVERSATIONS, readAssistantCache, writeAssistantCache } from '@/lib/ai-assistant/cache';

type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  clarificationQuestions?: string[];
};

type ServiceStatus = { kind: 'checking' | 'unavailable' } | { kind: 'reported'; status: string };
type ResultState = 'untouched' | 'clarifying' | 'empty' | 'results';
type ResetReason = 'unavailable' | 'expired' | 'evicted' | 'notFound';
type SortKey = 'ai' | 'matchScore' | 'followers' | 'price' | 'rating';
type SearchMode = 'filter' | 'preferred';

/** Unified card model for chat recommendations and structured-search matches. */
type KolResultItem = {
  kolId: number;
  slug: string | null;
  displayName: string;
  avatarUrl: string | null;
  categories: string[];
  platforms: KolRecommendationPlatform[];
  priceFrom: number | null;
  rating: number | null;
  completedBookingCount: number;
  matchScore: number | null;
  reason: string;
  reasonCodes: string[];
};

type SearchState = {
  mode: SearchMode;
  items: KolResultItem[];
  criteria: AiPublicCriteria;
  hasMore: boolean;
};

const PLATFORM_OPTIONS = ['TIKTOK', 'INSTAGRAM', 'YOUTUBE', 'FACEBOOK'] as const;
const GENDER_OPTIONS = [
  { value: 'MALE', label: 'Nam' },
  { value: 'FEMALE', label: 'Nữ' },
  { value: 'OTHER', label: 'Khác' },
];
const SERVICE_TYPE_OPTIONS = [
  { value: 'POST', label: 'Bài viết' },
  { value: 'VIDEO', label: 'Video' },
  { value: 'LIVESTREAM', label: 'Livestream' },
  { value: 'STORY', label: 'Story' },
  { value: 'COMBO', label: 'Combo' },
];
const GOAL_OPTIONS = [
  { value: 'AWARENESS', label: 'Nhận diện' },
  { value: 'ENGAGEMENT', label: 'Tương tác' },
  { value: 'CONSIDERATION', label: 'Cân nhắc' },
  { value: 'CONVERSION', label: 'Chuyển đổi' },
  { value: 'OTHER', label: 'Khác' },
];

function resultItemFromRecommendation(item: KolRecommendationItem): KolResultItem {
  return {
    kolId: item.kolId,
    slug: item.slug ?? null,
    displayName: item.displayName,
    avatarUrl: item.avatarUrl ?? null,
    categories: item.categories,
    platforms: item.platforms,
    priceFrom: item.priceFrom,
    rating: item.rating,
    completedBookingCount: item.completedBookingCount,
    matchScore: item.matchScore,
    reason: item.reason,
    reasonCodes: item.reasonCodes ?? [],
  };
}

function resultItemFromMatch(match: AiKolMatch): KolResultItem {
  return {
    kolId: match.kolId,
    slug: match.slug ?? null,
    displayName: match.displayName,
    avatarUrl: match.avatarUrl ?? null,
    categories: Array.isArray(match.categories) ? match.categories : [],
    platforms: Array.isArray(match.platforms) ? match.platforms : [],
    priceFrom: match.priceFrom ?? null,
    rating: match.rating ?? null,
    completedBookingCount: match.completedBookingCount ?? 0,
    matchScore: match.matchScore ?? null,
    reason: match.reason ?? '',
    reasonCodes: match.explanation?.reasonCodes ?? [],
  };
}

/** Contract: null, or 0 plus SCORE_UNAVAILABLE, means “no scorable data”, not a real zero. */
function isScoreUnavailable(item: KolResultItem): boolean {
  return item.matchScore == null || (item.matchScore === 0 && item.reasonCodes.includes('SCORE_UNAVAILABLE'));
}

function scoreSortValue(item: KolResultItem): number {
  return isScoreUnavailable(item) ? -1 : (item.matchScore ?? -1);
}

/** N counts the OTHER items in the currently displayed list that share this score. */
function sameFitCount(item: KolResultItem, list: KolResultItem[]): number {
  if (!item.reasonCodes.includes('SAME_FIT') || item.matchScore == null) return 0;
  return list.filter((other) => other.kolId !== item.kolId && other.matchScore === item.matchScore).length;
}

type CriteriaRow = { label: string; value: string | null; highlight?: boolean };

function legacyCriteriaRows(criteria: KolSearchCriteria): CriteriaRow[] {
  return [
    { label: 'Ngành hàng', value: criteria.category },
    { label: 'Nền tảng', value: criteria.platforms.length ? criteria.platforms.join(', ') : null, highlight: !criteria.platforms.length },
    { label: 'Người theo dõi tối thiểu', value: formatNumber(criteria.minFollowers) },
    { label: 'Người theo dõi tối đa', value: formatNumber(criteria.maxFollowers) },
    { label: 'Ngân sách tối thiểu', value: formatCurrency(criteria.minBudget) },
    { label: 'Ngân sách tối đa', value: formatCurrency(criteria.maxBudget) },
    { label: 'Khu vực', value: criteria.location },
    { label: 'Giới tính', value: enumLabel(GENDER_OPTIONS, criteria.gender) },
    { label: 'Mục tiêu', value: enumLabel(GOAL_OPTIONS, criteria.campaignGoal) ?? criteria.campaignGoal },
    { label: 'Dịch vụ', value: enumLabel(SERVICE_TYPE_OPTIONS, criteria.serviceType) ?? criteria.serviceType },
  ];
}

function publicCriteriaRows(criteria: AiPublicCriteria): CriteriaRow[] {
  const minFollowers = parseDecimalString(criteria.minFollowers);
  const maxFollowers = parseDecimalString(criteria.maxFollowers);
  const minBudget = parseDecimalString(criteria.minBudgetVnd);
  const maxBudget = parseDecimalString(criteria.maxBudgetVnd);
  const location = [criteria.city, criteria.country].filter(Boolean).join(', ') || null;
  return [
    { label: 'Ngành hàng', value: criteria.categorySlug ?? null },
    { label: 'Nền tảng', value: criteria.platforms?.length ? criteria.platforms.join(', ') : null, highlight: !criteria.platforms?.length },
    { label: 'Người theo dõi tối thiểu', value: formatNumber(minFollowers) },
    { label: 'Người theo dõi tối đa', value: formatNumber(maxFollowers) },
    { label: 'Ngân sách tối thiểu', value: formatCurrency(minBudget) },
    { label: 'Ngân sách tối đa', value: formatCurrency(maxBudget) },
    { label: 'Khu vực', value: location },
    { label: 'Giới tính', value: criteria.gender ? enumLabel(GENDER_OPTIONS, criteria.gender) ?? criteria.gender : null },
    { label: 'Mục tiêu', value: criteria.goal ? enumLabel(GOAL_OPTIONS, criteria.goal) ?? criteria.goal : null },
    { label: 'Dịch vụ', value: criteria.serviceType ? enumLabel(SERVICE_TYPE_OPTIONS, criteria.serviceType) ?? criteria.serviceType : null },
  ];
}

/** Chat legacy criteria → search-shape prefill (category is already a slug per backend). */
function legacyCriteriaToPublic(criteria: KolSearchCriteria): AiPublicCriteria {
  return {
    categorySlug: criteria.category,
    platforms: criteria.platforms,
    minFollowers: criteria.minFollowers == null ? null : String(criteria.minFollowers),
    maxFollowers: criteria.maxFollowers == null ? null : String(criteria.maxFollowers),
    minBudgetVnd: criteria.minBudget == null ? null : String(criteria.minBudget),
    maxBudgetVnd: criteria.maxBudget == null ? null : String(criteria.maxBudget),
    city: criteria.location?.split(',')[0]?.trim() || null,
    gender: criteria.gender,
    serviceType: criteria.serviceType,
    goal: criteria.campaignGoal,
  };
}

function parseDecimalString(value: string | null | undefined): number | null {
  if (typeof value !== 'string' || !/^\d+(\.\d+)?$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function enumLabel(options: { value: string; label: string }[], value: string | null): string | null {
  return options.find((option) => option.value === value)?.label ?? null;
}

type CriteriaForm = {
  categorySlug: string;
  platforms: string[];
  minFollowers: string;
  maxFollowers: string;
  minBudgetVnd: string;
  maxBudgetVnd: string;
  city: string;
  country: string;
  gender: string;
  serviceType: string;
  goal: string;
  mode: SearchMode;
};

function buildCriteriaForm(prefill: AiPublicCriteria): CriteriaForm {
  return {
    categorySlug: prefill.categorySlug ?? '',
    platforms: Array.isArray(prefill.platforms) ? prefill.platforms : [],
    minFollowers: prefill.minFollowers ?? '',
    maxFollowers: prefill.maxFollowers ?? '',
    minBudgetVnd: prefill.minBudgetVnd ?? '',
    maxBudgetVnd: prefill.maxBudgetVnd ?? '',
    city: prefill.city ?? '',
    country: prefill.country ?? '',
    gender: prefill.gender ?? '',
    serviceType: prefill.serviceType ?? '',
    goal: prefill.goal ?? '',
    mode: 'filter',
  };
}

/** Turns the form into the canonical search body; throws a user-readable Error on bad input. */
function buildSearchRequest(form: CriteriaForm): AiSearchRequest {
  const followers = numericField('Số người theo dõi', form.minFollowers, form.maxFollowers);
  const budget = numericField('Ngân sách', form.minBudgetVnd, form.maxBudgetVnd);
  const platforms = form.platforms
    .map((platform) => platform.trim().toUpperCase())
    .filter(Boolean);
  if (platforms.some((platform) => !PLATFORM_OPTIONS.includes(platform as (typeof PLATFORM_OPTIONS)[number]))) {
    throw new Error('Nền tảng không hợp lệ.');
  }
  const criteria = {
    ...(form.categorySlug.trim() && { categorySlug: form.categorySlug.trim().toLowerCase() }),
    ...(platforms.length && { platforms }),
    ...(followers.min != null && { minFollowers: followers.min }),
    ...(followers.max != null && { maxFollowers: followers.max }),
    ...(budget.min != null && { minBudgetVnd: budget.min }),
    ...(budget.max != null && { maxBudgetVnd: budget.max }),
    ...(form.city.trim() && { city: form.city.trim() }),
    ...(form.country.trim() && { country: form.country.trim() }),
    ...(form.gender && { gender: form.gender }),
    ...(form.serviceType && { serviceType: form.serviceType }),
  };
  const request: AiSearchRequest = { ...criteria, ...(form.goal && { goal: form.goal }) };
  if (form.mode === 'preferred') {
    return { preferred: criteria };
  }
  return request;
}

function numericField(label: string, min: string, max: string): { min: number | null; max: number | null } {
  const parse = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (!/^\d+$/.test(trimmed)) throw new Error(`${label} chỉ nhận số không âm.`);
    return Number(trimmed);
  };
  const low = parse(min);
  const high = parse(max);
  if (low != null && high != null && low > high) throw new Error(`${label} tối thiểu không được lớn hơn tối đa.`);
  return { min: low, max: high };
}

function CriteriaEditor({ categories, prefill, onCancel, onSubmit }: {
  categories: CategoryResponse[] | null;
  prefill: AiPublicCriteria;
  onCancel: () => void;
  onSubmit: (request: AiSearchRequest) => Promise<void>;
}) {
  const [form, setForm] = useState(() => buildCriteriaForm(prefill));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function update<K extends keyof CriteriaForm>(key: K, value: CriteriaForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function togglePlatform(platform: string) {
    setForm((current) => ({
      ...current,
      platforms: current.platforms.includes(platform)
        ? current.platforms.filter((item) => item !== platform)
        : [...current.platforms, platform],
    }));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError('');
    let request: AiSearchRequest;
    try {
      request = buildSearchRequest(form);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Tiêu chí chưa hợp lệ.');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit(request);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Không tìm được KOL lúc này. Vui lòng thử lại sau.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-pin-red" />
          <h2 className="font-display text-[18px] font-bold text-ink">Chỉnh sửa tiêu chí</h2>
        </div>
        <ActionButton type="button" onClick={onCancel} variant="secondary">Đóng</ActionButton>
      </div>

      <fieldset className="rounded-md border border-hairline bg-surface-soft p-3">
        <legend className="px-1 text-xs font-bold uppercase text-mute">Chế độ áp dụng</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <AfRadio
            name="criteria-mode"
            value="filter"
            checked={form.mode === 'filter'}
            onCheckedChange={(checked) => { if (checked) update('mode', 'filter'); }}
            label="Lọc bắt buộc"
            description="Chỉ hiện hồ sơ khớp tất cả điều kiện."
            className="rounded-md kol-surface bg-canvas p-3 text-sm"
          />
          <AfRadio
            name="criteria-mode"
            value="preferred"
            checked={form.mode === 'preferred'}
            onCheckedChange={(checked) => { if (checked) update('mode', 'preferred'); }}
            label="Chỉ ưu tiên"
            description="Không loại hồ sơ; điều kiện dùng để chấm điểm ưu tiên."
            className="rounded-md kol-surface bg-canvas p-3 text-sm"
          />
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <label className="text-sm">
          <span className="mb-1 block text-[11px] font-bold uppercase text-mute">Ngành hàng</span>
          <DropdownField
            value={form.categorySlug}
            onValueChange={(value) => update('categorySlug', value)}
            className="max-w-full w-full"
            aria-label="Ngành hàng"
          >
            <option value="">Tất cả</option>
            {(categories ?? []).map((category) => (
              <option key={category.slug} value={category.slug}>{category.name}</option>
            ))}
          </DropdownField>
          {categories === null && <span className="mt-1 block text-xs text-mute">Đang tải danh mục…</span>}
        </label>

        <fieldset className="text-sm sm:col-span-2">
          <legend className="mb-1 text-[11px] font-bold uppercase text-mute">Nền tảng</legend>
          <div className="flex flex-wrap gap-2">
            {PLATFORM_OPTIONS.map((platform) => (
              <ActionButton
                key={platform}
                type="button"
                onClick={() => togglePlatform(platform)}
                aria-pressed={form.platforms.includes(platform)}
                className={`rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                  form.platforms.includes(platform)
                    ? 'border-ink bg-ink text-on-dark'
                    : 'border-hairline bg-canvas text-ink hover:border-ink'
                }`}
              >
                {formatPlatform(platform)}
              </ActionButton>
            ))}
          </div>
        </fieldset>

        <div className="text-sm">
          <span className="mb-1 block text-[11px] font-bold uppercase text-mute">Follower tối thiểu</span>
          <TextField
            type="text"
            inputMode="numeric"
            value={form.minFollowers}
            onChange={(event) => update('minFollowers', event.target.value)}
            className="pin-input w-full"
            aria-label="Follower tối thiểu"
          />
        </div>
        <div className="text-sm">
          <span className="mb-1 block text-[11px] font-bold uppercase text-mute">Follower tối đa</span>
          <TextField
            type="text"
            inputMode="numeric"
            value={form.maxFollowers}
            onChange={(event) => update('maxFollowers', event.target.value)}
            className="pin-input w-full"
            aria-label="Follower tối đa"
          />
        </div>
        <div className="text-sm">
          <span className="mb-1 block text-[11px] font-bold uppercase text-mute">Ngân sách tối thiểu (VND)</span>
          <TextField
            type="text"
            inputMode="numeric"
            value={form.minBudgetVnd}
            onChange={(event) => update('minBudgetVnd', event.target.value)}
            className="pin-input w-full"
            aria-label="Ngân sách tối thiểu (VND)"
          />
        </div>
        <div className="text-sm">
          <span className="mb-1 block text-[11px] font-bold uppercase text-mute">Ngân sách tối đa (VND)</span>
          <TextField
            type="text"
            inputMode="numeric"
            value={form.maxBudgetVnd}
            onChange={(event) => update('maxBudgetVnd', event.target.value)}
            className="pin-input w-full"
            aria-label="Ngân sách tối đa (VND)"
          />
        </div>
        <div className="text-sm">
          <span className="mb-1 block text-[11px] font-bold uppercase text-mute">Thành phố</span>
          <TextField
            type="text"
            value={form.city}
            onChange={(event) => update('city', event.target.value)}
            className="pin-input w-full"
            aria-label="Thành phố"
          />
        </div>
        <label className="text-sm">
          <span className="mb-1 block text-[11px] font-bold uppercase text-mute">Giới tính</span>
          <DropdownField
            value={form.gender}
            onValueChange={(value) => update('gender', value)}
            className="max-w-full w-full"
            aria-label="Giới tính"
          >
            <option value="">Không yêu cầu</option>
            {GENDER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </DropdownField>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-[11px] font-bold uppercase text-mute">Dịch vụ</span>
          <DropdownField
            value={form.serviceType}
            onValueChange={(value) => update('serviceType', value)}
            className="max-w-full w-full"
            aria-label="Dịch vụ"
          >
            <option value="">Không yêu cầu</option>
            {SERVICE_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </DropdownField>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-[11px] font-bold uppercase text-mute">Mục tiêu chiến dịch</span>
          <DropdownField
            value={form.goal}
            onValueChange={(value) => update('goal', value)}
            className="max-w-full w-full"
            aria-label="Mục tiêu chiến dịch"
          >
            <option value="">Không yêu cầu</option>
            {GOAL_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </DropdownField>
        </label>
      </div>

      {error && <p role="alert" className="rounded-md border border-pin-red/30 bg-pin-red/5 px-3 py-2 text-sm font-semibold text-pin-red">{error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <ActionButton type="submit" disabled={submitting} variant="accent">
          {submitting ? <AfSpinner size={16} /> : 'Tìm KOL'}
        </ActionButton>
        <ActionButton type="button" onClick={onCancel} variant="secondary">Hủy</ActionButton>
        <span className="text-xs text-mute">{form.mode === 'preferred' ? 'Điều kiện trên sẽ thành ưu tiên mềm, không loại hồ sơ.' : 'Kết quả thay thế danh sách hiện tại; có thể quay lại.'}</span>
      </div>
    </form>
  );
}
type ChatError = { kind: 'error'; message: string; prompt: string; retry?: { conversationId: string | null } };
type Turn = { kind: 'idle' | 'pending' | 'slow' } | ChatError;
type ActivePanel = 'chat' | 'results';

const MAX_MESSAGE_LENGTH = 4000;
const LOGIN_REDIRECT_URL = `/auth/login?redirect=${encodeURIComponent('/ai-assistant')}`;

type ConversationHistoryItem = {
  conversationId: string;
  title: string;
  createdAt: number;
  lastActivityAt: number;
  expiresAt?: number;
  resultState: ResultState;
  messages: Message[];
  criteria: KolSearchCriteria;
  recommendations: KolRecommendationItem[];
  selectedKolId: number | null;
};

const EMPTY_CRITERIA: KolSearchCriteria = {
  category: null,
  platforms: [],
  minFollowers: null,
  maxFollowers: null,
  minBudget: null,
  maxBudget: null,
  location: null,
  gender: null,
  campaignGoal: null,
  serviceType: null,
};

const PROMPT_EXAMPLES = [
  'Tìm KOL thời trang trên TikTok, trên 100k follower',
  'Tìm creator làm review mỹ phẩm, ngân sách dưới 8 triệu',
  'Tìm YouTuber công nghệ có engagement tốt',
];

const QUICK_PLATFORM_REPLIES = ['TikTok', 'Instagram', 'YouTube', 'Facebook'];

export default function AiAssistantPage() {
  const { user, isLoading } = useAuth();
  const session = getAuthSession();
  const isBrand = user?.role === 'BRAND' && user.status === 'ACTIVE' && user.userId > 0;

  if (!isLoading && isBrand) {
    return <BrandEligibility key={`${user.userId}:${session}`} userId={user.userId} email={user.email} session={session} />;
  }
  return <AssistantGate kind={isLoading ? 'checking' : 'restricted'} guest={!user} />;
}

function AssistantGate({ kind, guest, onRetry }: {
  kind: 'checking' | 'restricted' | 'error'; guest?: boolean; onRetry?: () => void;
}) {
  return (
    // Same locked shell as the workspace (see AssistantWorkspace), except that the card
    // area scrolls itself: the closed-access card can grow (retry button, longer error
    // text) and must stay reachable rather than be clipped.
    <div className="[@media(min-height:640px)]:flex [@media(min-height:640px)]:h-[100dvh] [@media(min-height:640px)]:flex-col [@media(min-height:640px)]:overflow-hidden">
      <Header />
      <main className="min-h-screen bg-surface-soft px-4 py-8 [@media(min-height:640px)]:min-h-0 [@media(min-height:640px)]:flex-1 [@media(min-height:640px)]:overflow-y-auto">
        <section className="mx-auto max-w-xl rounded-md kol-surface bg-canvas p-6">
          <h1 className="scroll-mt-24 font-display text-[22px] font-bold text-ink">Tìm KOL bằng AI</h1>
          {kind === 'checking' ? <p role="status">Đang kiểm tra quyền truy cập…</p>
            : kind === 'error' ? <p role="alert">Chưa xác minh được hồ sơ Brand.</p>
              : guest ? (
                  <p className="mt-2">Đăng nhập với tài khoản Brand đã duyệt để dùng trợ lý.</p>
                )
              : (
                  <p className="mt-2">Hồ sơ brand chưa được duyệt. Trợ lý chỉ mở cho tài khoản Brand đang hoạt động có hồ sơ đã duyệt.</p>
                )}
          {guest && kind === 'restricted' && <Link href={LOGIN_REDIRECT_URL} className="btn-pin-primary mt-4">Đăng nhập</Link>}
          {onRetry && <ActionButton type="button" onClick={onRetry} variant="secondary" className="mt-4">Kiểm tra lại hồ sơ</ActionButton>}
        </section>
      </main>
    </div>
  );
}

function BrandEligibility({ userId, email, session }: { userId: number; email: string; session: string | null }) {
  const [gate, setGate] = useState<'checking' | 'restricted' | 'error' | 'approved'>('checking');
  const [check, setCheck] = useState(0);

  useEffect(() => {
    let live = true;
    Promise.all([authApi.getMe(), brandApi.getMyProfile()])
      .then(([user, profile]) => {
        if (!live || getAuthSession() !== session) return;
        setGate(user.id === userId && user.role === 'BRAND' && user.status === 'ACTIVE' &&
          profile.userId === userId && profile.status === 'APPROVED' ? 'approved' : 'restricted');
      })
      .catch(() => {
        if (live && getAuthSession() === session) setGate('error');
      });
    return () => { live = false; };
  }, [userId, session, check]);

  if (gate !== 'approved') return <AssistantGate kind={gate} onRetry={gate === 'error' ? () => {
    setGate('checking');
    setCheck((value) => value + 1);
  } : undefined} />;
  return <AssistantWorkspace userId={userId} email={email} session={session} onNotApproved={() => setGate('restricted')} />;
}

function AssistantWorkspace({ userId, email, session, onNotApproved }: {
  userId: number; email: string; session: string | null; onNotApproved: () => void;
}) {
  const [initial] = useState(() => readSnapshot(userId));
  const [history, setHistory] = useState(initial.history);
  const cache = useRef(initial);
  const [conversation, setConversation] = useState(initial.active);
  const conversationId = conversation?.conversationId ?? null;
  const messages = conversation?.messages ?? [];
  const criteria = conversation?.criteria ?? EMPTY_CRITERIA;
  const recommendations = conversation?.recommendations ?? [];
  const selectedKolId = conversation?.selectedKolId ?? null;
  const [input, setInput] = useState('');
  const [turn, setTurn] = useState<Turn>({ kind: 'idle' });
  const [pendingMessage, setPendingMessage] = useState<Message | null>(null);
  const [resetReason, setResetReason] = useState<ResetReason | null>(initial.expired ? 'unavailable' : null);
  const [serviceStatus, setServiceStatus] = useState<ServiceStatus>({ kind: 'checking' });
  const [activePanel, setActivePanel] = useState<ActivePanel>('chat');
  const [sortKey, setSortKey] = useState<SortKey>('ai');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [searchState, setSearchState] = useState<SearchState | null>(null);
  const [searchSelectedKolId, setSearchSelectedKolId] = useState<number | null>(null);
  const [chatHasMore, setChatHasMore] = useState(false);
  const [chatCriteriaState, setChatCriteriaState] = useState<AiPublicCriteria | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [categories, setCategories] = useState<CategoryResponse[] | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const searchRequest = useRef<AbortController | null>(null);
  const isLoading = turn.kind === 'pending' || turn.kind === 'slow';

  useEffect(() => {
    if (getAuthSession() === session) saveSnapshot(userId, initial);
    const controller = new AbortController();
    aiAssistantApi.health(controller.signal)
      .then(({ status }) => {
        if (!controller.signal.aborted) setServiceStatus({ kind: 'reported', status });
      })
      .catch(() => {
        if (!controller.signal.aborted) setServiceStatus({ kind: 'unavailable' });
      });
    return () => {
      controller.abort();
      request.current?.abort();
      request.current = null;
      searchRequest.current?.abort();
      searchRequest.current = null;
    };
  }, [initial, session, userId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [conversation, pendingMessage, turn.kind]);

  useEffect(() => {
    if (!history.length) return;
    const expiresAt = Math.min(...history.map((item) => conversationExpiresAt(item.createdAt, item.lastActivityAt, item.expiresAt)));
    function prune() {
      if (getAuthSession() !== session) return;
      const current = cache.current;
      if (current.active && hasExpired(current.active)) {
        // A turn sent before the deadline can receive a new deadline or a typed 404.
        if (!request.current) expireConversation(current.active);
      } else if (current.history.some(hasExpired)) {
        persist(current.active, current.history, current.expired);
      }
    }
    const timer = window.setTimeout(prune, Math.max(0, expiresAt - Date.now()));
    window.addEventListener('focus', prune);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', prune);
    };
  });

  const conversationItems = useMemo(
    () => recommendations.map(resultItemFromRecommendation),
    [recommendations],
  );
  const displayItems = searchState ? searchState.items : conversationItems;
  const sortedItems = useMemo(() => {
    if (sortKey === 'ai' || !displayItems.length) return displayItems;
    return [...displayItems].sort((a, b) => {
      if (sortKey === 'followers') return totalFollowers(b) - totalFollowers(a);
      if (sortKey === 'price') return nullablePrice(a.priceFrom) - nullablePrice(b.priceFrom);
      if (sortKey === 'rating') return (b.rating ?? 0) - (a.rating ?? 0);
      return scoreSortValue(b) - scoreSortValue(a);
    });
  }, [displayItems, sortKey]);

  const activeSelectedKolId = searchState ? searchSelectedKolId : selectedKolId;
  const selectedKol = sortedItems.find((kol) => kol.kolId === activeSelectedKolId) ?? sortedItems[0] ?? null;

  useEffect(() => {
    if (!editorOpen || categories) return;
    let live = true;
    getCategoriesCached()
      .then((list) => {
        if (live && getAuthSession() === session) setCategories(list);
      })
      .catch(() => {
        if (live && getAuthSession() === session) setCategories([]);
      });
    return () => { live = false; };
  }, [editorOpen, categories, session]);

  function persist(active: ConversationHistoryItem | null, items: ConversationHistoryItem[], wasExpired = false) {
    if (getAuthSession() !== session) return;
    const history = items.filter((item) => !hasExpired(item))
      .sort((a, b) => b.lastActivityAt - a.lastActivityAt).slice(0, MAX_CONVERSATIONS);
    const snapshot = { active, history, expired: wasExpired };
    cache.current = snapshot;
    saveSnapshot(userId, snapshot);
    setHistory(history);
    setConversation(active);
  }

  function abandonTurn() {
    request.current?.abort();
    request.current = null;
    setTurn({ kind: 'idle' });
    setPendingMessage(null);
  }

  function expireConversation(item: ConversationHistoryItem, reason: ResetReason = 'unavailable') {
    persist(null, cache.current.history.filter((entry) => entry.conversationId !== item.conversationId), true);
    abandonTurn();
    setResetReason(reason);
    setActivePanel('chat');
  }

  async function sendMessage(text = input, retryConversationId?: string | null) {
    if (getAuthSession() !== session || request.current) return;
    const prompt = text.trim();
    if (!prompt || (retryConversationId === undefined && turn.kind === 'error' && turn.prompt === prompt)) return;
    if (prompt.length > MAX_MESSAGE_LENGTH) {
      setTurn({ kind: 'error', message: 'Tin nhắn không được dài quá 4000 ký tự.', prompt });
      return;
    }
    const before = cache.current.active;
    const baseId = before?.conversationId ?? null;
    if (retryConversationId !== undefined && retryConversationId !== baseId) return;
    if (before && hasExpired(before)) {
      expireConversation(before);
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    const ownsRequest = () => request.current === controller && !controller.signal.aborted && getAuthSession() === session;
    const sentAt = Date.now();
    const userMessage: Message = { id: crypto.randomUUID(), role: 'user', content: prompt };
    setPendingMessage(userMessage);
    setTurn({ kind: 'pending' });
    setResetReason(null);
    const timer = window.setTimeout(() => {
      if (ownsRequest()) setTurn({ kind: 'slow' });
    }, 3000);

    try {
      const response = await aiAssistantApi.chat({ conversationId: baseId, message: prompt, schemaVersion: 2 }, controller.signal);
      if (!ownsRequest()) return;
      const continues = before?.conversationId === response.conversationId;
      const nextRecommendations = (Array.isArray(response.recommendations) ? response.recommendations : [])
        .map(normalizeRecommendation).filter((item): item is KolRecommendationItem => item !== null);
      const questions = Array.isArray(response.clarificationQuestions)
        ? response.clarificationQuestions.filter((item) => typeof item === 'string') : [];
      const nextMessages: Message[] = [...(continues ? before.messages : []), userMessage, {
        id: crypto.randomUUID(), role: 'assistant', content: response.reply, clarificationQuestions: questions,
      }];
      const item: ConversationHistoryItem = {
        conversationId: response.conversationId,
        title: getConversationTitle(nextMessages),
        createdAt: continues ? before.createdAt : sentAt,
        lastActivityAt: sentAt,
        expiresAt: parseExpiry(response.expiresAt) ?? (continues ? before.expiresAt : undefined),
        messages: nextMessages,
        criteria: normalizeCriteria(response.criteria),
        recommendations: nextRecommendations,
        selectedKolId: nextRecommendations[0]?.kolId ?? null,
        resultState: response.needClarification === true ? 'clarifying' : nextRecommendations.length ? 'results' : 'empty',
      };
      if (hasExpired(item)) {
        expireConversation(item);
        return;
      }
      persist(item, [item, ...cache.current.history.filter((entry) => entry.conversationId !== baseId && entry.conversationId !== item.conversationId)]);
      setTurn({ kind: 'idle' });
      setInput('');
      setSearchState(null);
      setSearchSelectedKolId(null);
      setChatHasMore(response.result?.hasMore === true);
      setChatCriteriaState(response.result?.criteriaState?.required ?? null);
      if (item.resultState === 'results') setActivePanel('results');
    } catch (error) {
      if (!ownsRequest()) return;
      if (error instanceof ApiError && error.status === 403 && error.errorCode === 'BRAND_PROFILE_NOT_APPROVED') {
        onNotApproved();
        return;
      }
      const reason = getResetReason(error);
      if (before && reason) {
        expireConversation(before, reason);
        return;
      }
      const failure = classifyChatError(error);
      setTurn({ kind: 'error', message: failure.message, prompt,
        retry: failure.retryable ? { conversationId: baseId } : undefined });
      setInput(prompt);
    } finally {
      window.clearTimeout(timer);
      if (ownsRequest()) {
        request.current = null;
        setPendingMessage(null);
      }
    }
  }

  function startNewConversation() {
    abandonTurn();
    persist(null, cache.current.history);
    setInput('');
    setResetReason(null);
    setActivePanel('chat');
    setHistoryOpen(false);
    clearSearchState();
    setChatHasMore(false);
    setChatCriteriaState(null);
  }

  function clearSearchState() {
    searchRequest.current?.abort();
    searchRequest.current = null;
    setSearchState(null);
    setSearchSelectedKolId(null);
  }

  function selectResultKol(kolId: number) {
    if (searchState) {
      setSearchSelectedKolId(kolId);
      return;
    }
    selectKol(kolId);
  }

  async function runStructuredSearch(requestBody: AiSearchRequest): Promise<void> {
    if (getAuthSession() !== session) throw new ApiError(0, null, 'Phiên đăng nhập đã thay đổi.', 'aborted');
    searchRequest.current?.abort();
    const controller = new AbortController();
    searchRequest.current = controller;
    try {
      const response = await aiAssistantApi.search(requestBody, controller.signal);
      if (getAuthSession() !== session || searchRequest.current !== controller) return;
      setSearchState({
        mode: requestBody.preferred ? 'preferred' : 'filter',
        items: response.matches.map(resultItemFromMatch),
        criteria: response.criteria ?? {},
        hasMore: response.hasMore === true,
      });
      setSearchSelectedKolId(null);
      setEditorOpen(false);
      setSortKey('ai');
      setActivePanel('results');
    } catch (error) {
      if (searchRequest.current === controller) searchRequest.current = null;
      if (error instanceof ApiError && error.status === 403 && error.errorCode === 'BRAND_PROFILE_NOT_APPROVED') {
        onNotApproved();
        return;
      }
      throw error;
    } finally {
      if (searchRequest.current === controller) searchRequest.current = null;
    }
  }

  function hydrateConversation(item: ConversationHistoryItem) {
    abandonTurn();
    setInput('');
    setHistoryOpen(false);
    if (hasExpired(item)) {
      expireConversation(item);
      return;
    }
    persist(item, cache.current.history);
    setResetReason(null);
    setActivePanel(item.resultState === 'results' ? 'results' : 'chat');
    clearSearchState();
    setChatHasMore(false);
    setChatCriteriaState(null);
  }

  function deleteConversation(conversationToDelete: string) {
    const current = cache.current;
    const nextHistory = current.history.filter((item) => item.conversationId !== conversationToDelete);
    if (current.active?.conversationId === conversationToDelete) {
      abandonTurn();
      persist(null, nextHistory);
      setInput('');
      setResetReason(null);
      setActivePanel('chat');
      clearSearchState();
      setChatHasMore(false);
      setChatCriteriaState(null);
    } else {
      persist(current.active, nextHistory, current.expired);
    }
  }

  function selectKol(kolId: number) {
    const active = cache.current.active;
    if (!active || hasExpired(active)) return;
    const selected = { ...active, selectedKolId: kolId };
    persist(selected, cache.current.history.map((item) => item.conversationId === active.conversationId ? selected : item));
  }

  const failure = turn.kind === 'error' ? turn : null;
  const retry = failure?.retry;
  const chatPanel = (
    <ChatPanel
      messages={pendingMessage ? [...messages, pendingMessage] : messages}
      input={input}
      isLoading={isLoading}
      slowLoading={turn.kind === 'slow'}
      error={failure?.message ?? ''}
      resetReason={resetReason}
      onStartNew={startNewConversation}
      onRetry={retry && failure ? () => { void sendMessage(failure.prompt, retry.conversationId); } : undefined}
      canSend={!!input.trim() && input.trim() !== failure?.prompt}
      onInputChange={setInput}
      onSend={() => sendMessage()}
      onPromptClick={setInput}
      onQuickReply={sendMessage}
      messagesEndRef={messagesEndRef}
    />
  );

  const criteriaRows = searchState
    ? publicCriteriaRows(searchState.criteria)
    : legacyCriteriaRows(criteria);

  const resultsPanel = (
    <ResultsPanel
      criteriaRows={criteriaRows}
      items={sortedItems}
      selectedKol={selectedKol}
      sortKey={sortKey}
      onSortChange={setSortKey}
      onSelectKol={selectResultKol}
      pending={isLoading}
      resultState={conversation?.resultState ?? 'untouched'}
      failed={!!failure}
      searchMode={searchState ? searchState.mode : null}
      hasMore={searchState ? searchState.hasMore : chatHasMore}
      onExitSearch={() => {
        clearSearchState();
        setSortKey('ai');
      }}
      onOpenEditor={() => setEditorOpen(true)}
      editorOpen={editorOpen}
      editor={
        <CriteriaEditor
          categories={categories}
          prefill={searchState ? searchState.criteria : (chatCriteriaState ?? legacyCriteriaToPublic(criteria))}
          onCancel={() => setEditorOpen(false)}
          onSubmit={runStructuredSearch}
        />
      }
    />
  );

  return (
    // Scroll lock: at >=640px of viewport height the page is exactly one viewport tall
    // (header in flow, main filling the rest) so the document never scrolls and each pane
    // scrolls inside itself. Nothing is clipped: every part that can grow outside a pane is
    // capped and scrolls itself — the criteria head at 65%, the composer block at 60% (so
    // error/reset banners and a multi-line message scroll instead of pushing the send button
    // out of the card). 640 is the lowest locked height: at 360x640 the chat pane still gets
    // ~137px of scroll and the composer stays in view. Below it (landscape phone, soft
    // keyboard, very short window) the page keeps its normal document scroll.
    <div className="[@media(min-height:640px)]:flex [@media(min-height:640px)]:h-[100dvh] [@media(min-height:640px)]:flex-col [@media(min-height:640px)]:overflow-hidden">
      <Header />
      <main className="min-h-screen bg-surface-soft text-body [@media(min-height:640px)]:min-h-0 [@media(min-height:640px)]:flex-1 [@media(min-height:640px)]:overflow-hidden">
        <div className="mx-auto max-w-[1440px] px-3 sm:px-6 py-4 sm:py-6 [@media(min-height:640px)]:h-full [@media(min-height:640px)]:min-h-0">
          <section className="bg-canvas border border-hairline rounded-md overflow-hidden [@media(min-height:640px)]:flex [@media(min-height:640px)]:h-full [@media(min-height:640px)]:min-h-0 [@media(min-height:640px)]:flex-col">
            <AssistantHeader
              status={serviceStatus}
              conversationId={conversationId}
              brandLabel={email}
              historyCount={history.length}
              onOpenHistory={() => setHistoryOpen(true)}
              onNewConversation={startNewConversation}
            />
            <ConversationHistorySheet
              open={historyOpen}
              conversations={history}
              activeConversationId={conversationId}
              onOpenChange={setHistoryOpen}
              onSelect={hydrateConversation}
              onDelete={deleteConversation}
              onNewConversation={startNewConversation}
            />

            <div className="lg:hidden border-b border-hairline-soft bg-surface-soft px-3 py-2 [@media(min-height:640px)]:shrink-0">
              <div className="grid grid-cols-2 rounded-full bg-secondary-bg p-1">
                <ActionButton
                  onClick={() => setActivePanel('chat')}
                  className={`h-9 rounded-full text-sm font-bold transition-colors ${
                    activePanel === 'chat' ? 'bg-canvas text-ink shadow-sm' : 'text-mute'
                  }`}
                >
                  Chat
                </ActionButton>
                <ActionButton
                  onClick={() => setActivePanel('results')}
                  className={`h-9 rounded-full text-sm font-bold transition-colors ${
                    activePanel === 'results' ? 'bg-canvas text-ink shadow-sm' : 'text-mute'
                  }`}
                >
                  Kết quả {displayItems.length > 0 ? `(${displayItems.length})` : ''}
                </ActionButton>
              </div>
            </div>

            <div className="grid min-h-[calc(100vh-148px)] lg:grid-cols-[minmax(360px,38%)_minmax(0,62%)] [@media(min-height:640px)]:min-h-0 [@media(min-height:640px)]:flex-1 [@media(min-height:640px)]:overflow-hidden">
              <div className={`border-r border-hairline-soft ${activePanel === 'chat' ? 'block' : 'hidden'} lg:block [@media(min-height:640px)]:min-h-0 [@media(min-height:640px)]:overflow-hidden`}>
                {chatPanel}
              </div>
              <div className={`${activePanel === 'results' ? 'block' : 'hidden'} lg:block [@media(min-height:640px)]:min-h-0 [@media(min-height:640px)]:overflow-hidden`}>
                {resultsPanel}
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

function AssistantHeader({
  status,
  conversationId,
  brandLabel,
  historyCount,
  onOpenHistory,
  onNewConversation,
}: {
  status: ServiceStatus;
  conversationId: string | null;
  brandLabel: string;
  historyCount: number;
  onOpenHistory: () => void;
  onNewConversation: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-hairline-soft bg-canvas px-4 py-4 sm:flex-row sm:items-center sm:justify-between [@media(min-height:640px)]:shrink-0">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="scroll-mt-24 font-display text-[22px] font-bold text-ink sm:text-[26px]">
            Tìm KOL bằng AI
          </h1>
          <StatusPill status={status} />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-mute">
          <span className="truncate">{brandLabel}</span>
          {conversationId && (
            <>
              <span className="h-1 w-1 rounded-full bg-ash" aria-hidden />
              <span className="truncate">Conversation {conversationId.slice(0, 8)}</span>
            </>
          )}
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap gap-2">
        <ActionButton onClick={onOpenHistory} variant="secondary">
          <History className="h-4 w-4" />
          Lịch sử{historyCount > 0 ? ` (${historyCount})` : ''}
        </ActionButton>
        <ActionButton onClick={onNewConversation} variant="secondary">
          <MessageSquarePlus className="h-4 w-4" />
          Cuộc trò chuyện mới
        </ActionButton>
      </div>
    </div>
  );
}

function ConversationHistorySheet({
  open,
  conversations,
  activeConversationId,
  onOpenChange,
  onSelect,
  onDelete,
  onNewConversation,
}: {
  open: boolean;
  conversations: ConversationHistoryItem[];
  activeConversationId: string | null;
  onOpenChange: (open: boolean) => void;
  onSelect: (item: ConversationHistoryItem) => void;
  onDelete: (conversationId: string) => void;
  onNewConversation: () => void;
}) {
  return (
    <AfDrawer open={open} onOpenChange={onOpenChange}
      title="Lịch sử trò chuyện"
      size="md"
      closeLabel="Đóng"
      className="w-full sm:max-w-md bg-canvas"
      bodyClassName="p-0"
    >
        <p className="border-b border-hairline-soft px-4 pb-4 text-sm text-mute">
          Mở lại các cuộc trò chuyện AI đã dùng trên trình duyệt này.
        </p>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {conversations.length === 0 ? (
            <div className="rounded-md border border-dashed border-hairline bg-surface-soft p-5 text-sm leading-6 text-mute">
              Chưa có lịch sử. Sau khi AI phản hồi, cuộc trò chuyện sẽ được lưu tại đây.
            </div>
          ) : (
            <div className="space-y-2">
              {conversations.map((conversation) => {
                const isActive = conversation.conversationId === activeConversationId;
                const recommendationCount = conversation.recommendations.length;

                return (
                  <div
                    key={conversation.conversationId}
                    className={`flex gap-2 rounded-md border bg-surface-soft p-2 transition-colors ${
                      isActive ? 'border-ink' : 'border-hairline hover:border-ink'
                    }`}
                  >
                    <ActionButton
                      type="button"
                      onClick={() => onSelect(conversation)}
                      className="min-w-0 flex-1 rounded-md px-2 py-2 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-bold text-ink">{conversation.title}</p>
                        {isActive && (
                          <AfTag tone="accent" shape="pill" size="xs" dot className="shrink-0 font-semibold">
                            Đang mở
                          </AfTag>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-mute">
                        {formatConversationTime(new Date(conversation.lastActivityAt).toISOString())}
                        {recommendationCount > 0 ? ` · ${recommendationCount} KOL` : ''}
                      </p>
                      <p className="mt-1 truncate text-xs text-ash">
                        Conversation {conversation.conversationId.slice(0, 8)}
                      </p>
                    </ActionButton>
                    <ActionButton
                      type="button"
                      onClick={() => onDelete(conversation.conversationId)}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-mute transition-colors hover:bg-secondary-bg hover:text-ink"
                      aria-label={`Xóa ${conversation.title}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </ActionButton>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="border-t border-hairline-soft p-4">
          <ActionButton onClick={onNewConversation} variant="accent" className="w-full">
            <MessageSquarePlus className="h-4 w-4" />
            Cuộc trò chuyện mới
          </ActionButton>
        </div>
    </AfDrawer>
  );
}

function StatusPill({ status }: { status: ServiceStatus }) {
  return (
    <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-surface-card px-3 py-1 text-xs font-bold text-mute">
      {status.kind === 'checking' ? 'Đang kiểm tra dịch vụ'
        : status.kind === 'reported' ? `Trạng thái báo cáo: ${status.status.trim().slice(0, 48)}`
          : 'Chưa xác định được trạng thái dịch vụ'}
    </span>
  );
}

function ChatPanel({
  messages,
  input,
  isLoading,
  slowLoading,
  error,
  resetReason,
  onStartNew,
  onRetry,
  canSend,
  onInputChange,
  onSend,
  onPromptClick,
  onQuickReply,
  messagesEndRef,
}: {
  messages: Message[];
  input: string;
  isLoading: boolean;
  slowLoading: boolean;
  error: string;
  resetReason: ResetReason | null;
  onStartNew: () => void;
  onRetry?: () => void;
  canSend: boolean;
  onInputChange: (value: string) => void;
  onSend: () => void;
  onPromptClick: (value: string) => void;
  onQuickReply: (value: string) => void;
  messagesEndRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className="flex h-full min-h-[calc(100vh-194px)] flex-col bg-canvas [@media(min-height:640px)]:min-h-0">
      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        {messages.length === 0 ? (
          <div className="flex min-h-[420px] flex-col justify-center">
            <div className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-full bg-ink text-on-dark">
              <Bot className="h-5 w-5" />
            </div>
            <h2 className="font-display text-[22px] font-bold text-ink">
              Nhập nhu cầu tìm KOL để bắt đầu.
            </h2>
            <p className="mt-2 max-w-[420px] text-sm leading-6 text-mute">
              Mô tả ngành hàng, nền tảng, follower, ngân sách hoặc mục tiêu chiến dịch bằng tiếng Việt.
            </p>
            <div className="mt-6 space-y-2">
              {PROMPT_EXAMPLES.map((prompt) => (
                <ActionButton
                  key={prompt}
                  onClick={() => onPromptClick(prompt)}
                  className="block w-full rounded-md border border-hairline bg-surface-soft px-4 py-3 text-left text-sm font-semibold text-ink transition-colors hover:border-ink"
                >
                  {prompt}
                </ActionButton>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((message) => (
              <MessageBubble key={message.id} message={message} onQuickReply={onQuickReply} disabled={isLoading} />
            ))}
            {isLoading && (
              <div className="flex items-start gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-on-dark">
                  <Bot className="h-4 w-4" />
                </span>
                <div className="rounded-md bg-surface-card px-4 py-3 text-sm text-ink">
                  <span className="inline-flex items-center gap-2">
                    <AfSpinner size={16} />
                    {slowLoading ? 'Phản hồi đang mất nhiều thời gian hơn…' : 'Đang chờ phản hồi…'}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Composer block: capped and scrollable at locked sizes, so a reset line, an error
          banner with retry, or a multi-line message can never push the send button out of
          the panel (60% leaves at least 40% of the panel for the message history). */}
      <div className="border-t border-hairline-soft bg-canvas p-3 sm:p-4 [@media(min-height:640px)]:max-h-[60%] [@media(min-height:640px)]:shrink-0 [@media(min-height:640px)]:overflow-y-auto">
        {resetReason && (
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <p role="status">{RESET_MESSAGES[resetReason]}</p>
            <ActionButton type="button" variant="secondary" onClick={onStartNew}>Bắt đầu phiên mới</ActionButton>
          </div>
        )}
        {error && (
          <div className="mb-3 rounded-md border border-pin-red/30 bg-pin-red/5 px-3 py-2 text-sm font-semibold text-pin-red">
            <p role="alert" className="flex items-center gap-2"><AlertCircle className="h-4 w-4" />{error}</p>
            {onRetry && <ActionButton type="button" onClick={onRetry} variant="secondary" className="mt-2">Thử gửi lại</ActionButton>}
          </div>
        )}
        <div className="flex items-end gap-2">
          <TextAreaField
            value={input}
            onChange={(e) => onInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                onSend();
              }
            }}
            disabled={isLoading}
            rows={3}
            aria-label="Tin nhắn cho AI"
            maxLength={MAX_MESSAGE_LENGTH}
            placeholder="Ví dụ: Tôi cần KOL thời trang trên TikTok, trên 100k follower, ngân sách dưới 10 triệu"
            className="pin-input min-h-[84px] flex-1 resize-none"
          />
          <ActionButton
            onClick={onSend}
            disabled={!canSend || isLoading}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-pin-red text-on-dark transition-colors hover:bg-pin-red-pressed disabled:cursor-not-allowed disabled:bg-surface-card disabled:text-ash"
            aria-label="Gửi"
          >
            {isLoading ? <AfSpinner size={20} /> : <SendHorizontal className="h-5 w-5" />}
          </ActionButton>
        </div>
      </div>
    </div>
  );
}

function MessageBubble({
  message,
  onQuickReply,
  disabled,
}: {
  message: Message;
  onQuickReply: (value: string) => void;
  disabled: boolean;
}) {
  const isUser = message.role === 'user';
  const showPlatformReplies =
    !isUser &&
    message.clarificationQuestions?.some((question) =>
      question.toLowerCase().includes('nền tảng') || question.toLowerCase().includes('platform'),
    );

  return (
    <div className={`flex items-start gap-3 ${isUser ? 'justify-end' : ''}`}>
      {!isUser && (
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-on-dark">
          <Bot className="h-4 w-4" />
        </span>
      )}
      <div className={`max-w-[86%] ${isUser ? 'order-first text-right' : ''}`}>
        <div
          className={`rounded-md px-4 py-3 text-sm leading-6 ${
            isUser ? 'bg-pin-red text-on-dark' : 'bg-surface-card text-ink'
          }`}
        >
          {message.content}
        </div>
        {!isUser && !!message.clarificationQuestions?.length && (
          <div className="mt-2 rounded-md kol-surface bg-canvas p-3 text-left">
            <p className="mb-2 text-xs font-bold uppercase text-mute">Cần làm rõ</p>
            <ul className="space-y-1.5 text-sm text-ink">
              {message.clarificationQuestions.map((question) => (
                <li key={question} className="flex gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-pin-red" />
                  <span>{question}</span>
                </li>
              ))}
            </ul>
            {showPlatformReplies && (
              <div className="mt-3 flex flex-wrap gap-2">
                {QUICK_PLATFORM_REPLIES.map((reply) => (
                  <ActionButton
                    key={reply}
                    onClick={() => onQuickReply(reply)}
                    disabled={disabled}
                    className="rounded-full bg-surface-card px-3 py-1.5 text-xs font-bold text-ink transition-colors hover:bg-secondary-bg disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {reply}
                  </ActionButton>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {isUser && (
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-card text-ink">
          <UserRound className="h-4 w-4" />
        </span>
      )}
    </div>
  );
}

function ResultsPanel({
  criteriaRows,
  items,
  selectedKol,
  sortKey,
  onSortChange,
  onSelectKol,
  pending,
  resultState,
  failed,
  searchMode,
  hasMore,
  onExitSearch,
  onOpenEditor,
  editorOpen,
  editor,
}: {
  criteriaRows: CriteriaRow[];
  items: KolResultItem[];
  selectedKol: KolResultItem | null;
  sortKey: SortKey;
  onSortChange: (value: SortKey) => void;
  onSelectKol: (kolId: number) => void;
  pending: boolean;
  resultState: ResultState;
  failed: boolean;
  searchMode: SearchMode | null;
  hasMore: boolean;
  onExitSearch: () => void;
  onOpenEditor: () => void;
  editorOpen: boolean;
  editor: React.ReactNode;
}) {
  return (
    // Below xl (one column: criteria, list, compare pane) the whole panel scrolls as one
    // region, which leaves the list far more room than three stacked scroll areas on a
    // phone. From xl the head is capped and each pane keeps its own scrollbar.
    <div className="flex h-full min-h-[calc(100vh-194px)] flex-col bg-surface-soft [@media(min-height:640px)]:min-h-0 [@media(min-height:640px)]:overflow-y-auto xl:[@media(min-height:640px)]:overflow-hidden">
      <div className="border-b border-hairline-soft bg-canvas p-4 sm:p-5 [@media(min-height:640px)]:shrink-0 xl:[@media(min-height:640px)]:min-h-0 xl:[@media(min-height:640px)]:max-h-[65%] xl:[@media(min-height:640px)]:overflow-y-auto">
        {editorOpen ? editor : <CriteriaSummary rows={criteriaRows} searchMode={searchMode} onEdit={onOpenEditor} />}
      </div>

      <div className="flex min-h-0 flex-1 flex-col xl:grid xl:grid-cols-[minmax(0,1fr)_320px] max-xl:[@media(min-height:640px)]:flex-none">
        <section className="min-h-0 overflow-y-auto p-4 sm:p-5 max-xl:[@media(min-height:640px)]:shrink-0">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-[20px] font-bold text-ink">KOL đề xuất</h2>
              {items.length > 0 && (
                <p className="text-sm text-mute">
                  {items.length} hồ sơ{searchMode === 'preferred' ? ' ưu tiên khớp' : ' được đề xuất'}
                </p>
              )}
            </div>
            <label className="inline-flex items-center gap-2 rounded-full bg-canvas px-3 py-2 text-sm font-bold text-ink">
              <SlidersHorizontal className="h-4 w-4" />
              <DropdownField
                value={sortKey}
                onValueChange={(value) => onSortChange(value as SortKey)}
                className="max-w-full"
                aria-label="Sắp xếp KOL"
              >
                <option value="ai">Theo AI đề xuất</option>
                <option value="matchScore">Điểm phù hợp</option>
                <option value="followers">Người theo dõi</option>
                <option value="price">Giá thấp</option>
                <option value="rating">Đánh giá</option>
              </DropdownField>
              <ChevronDown className="h-4 w-4 text-mute" />
            </label>
          </div>

          {searchMode && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md kol-surface bg-canvas px-3 py-2 text-sm">
              <p className="font-bold text-ink">
                {searchMode === 'preferred' ? 'Kết quả theo tiêu chí ưu tiên' : 'Kết quả theo tiêu chí bạn chỉnh sửa'}
              </p>
              <ActionButton type="button" onClick={onExitSearch} variant="secondary">
                Quay lại kết quả trò chuyện
              </ActionButton>
            </div>
          )}
          {hasMore && items.length > 0 && (
            <p className="mb-3 text-sm text-mute">Còn nhiều kết quả khớp hơn (đang hiển thị {items.length} hồ sơ đầu).</p>
          )}
          {pending && <p role="status" className="mb-3 text-sm text-mute">Đang chờ phản hồi cho yêu cầu mới…</p>}
          {failed && <p className="mb-3 text-sm text-mute">Không có phản hồi mới. Xem chi tiết ở Chat.</p>}
          {resultState === 'clarifying' && !pending && !failed && !searchMode && (
            <p className="mb-3 text-sm text-mute">Xem câu hỏi bổ sung ở Chat.</p>
          )}
          {items.length === 0 ? (
            searchMode ? (
              <EmptyResults
                title="Không có hồ sơ khớp"
                body="Không tìm thấy KOL khớp bộ tiêu chí này. Thử nới rộng bộ lọc hoặc bỏ bớt điều kiện."
                actionLabel="Sửa tiêu chí"
                onAction={onOpenEditor}
              />
            ) : pending || failed || resultState === 'clarifying' ? null : (
              <EmptyResults
                title={resultState === 'untouched' ? 'Chưa có KOL đề xuất' : 'Chưa có đề xuất cho lượt này'}
                body={resultState === 'untouched' ? 'Nhập nhu cầu tìm KOL ở tab Chat để bắt đầu.' : 'Xem phản hồi của AI trong tab Chat.'}
              />
            )
          ) : (
            <div className="space-y-3">
              {items.map((kol) => (
                <RecommendationCard
                  key={kol.kolId}
                  kol={kol}
                  sameFitCount={sameFitCount(kol, items)}
                  selected={selectedKol?.kolId === kol.kolId}
                  onSelect={() => onSelectKol(kol.kolId)}
                />
              ))}
            </div>
          )}
        </section>

        <aside id="kol-detail" className="border-t border-hairline-soft bg-canvas p-4 sm:p-5 xl:border-l xl:border-t-0 [@media(min-height:640px)]:min-h-0 [@media(min-height:640px)]:overflow-y-auto max-xl:[@media(min-height:640px)]:shrink-0">
          <SelectedKolDetail kol={selectedKol} onSelect={onSelectKol} />
        </aside>
      </div>
    </div>
  );
}

function CriteriaSummary({ rows, searchMode, onEdit }: {
  rows: CriteriaRow[]; searchMode: SearchMode | null; onEdit: () => void;
}) {
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-pin-red" />
          <h2 className="font-display text-[18px] font-bold text-ink">
            {searchMode === 'preferred' ? 'Tiêu chí ưu tiên' : searchMode ? 'Tiêu chí đang lọc' : 'Tiêu chí hiện tại'}
          </h2>
        </div>
        <ActionButton type="button" onClick={onEdit} variant="secondary">
          <SlidersHorizontal className="h-4 w-4" />
          Chỉnh sửa tiêu chí
        </ActionButton>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {rows.map((row) => (
          <div
            key={row.label}
            className={`rounded-md border px-3 py-2 ${
              row.value
                ? 'border-hairline bg-surface-soft'
                : row.highlight
                  ? 'border-pin-red/35 bg-pin-red/5'
                  : 'border-hairline-soft bg-canvas'
            }`}
          >
            <p className="text-[11px] font-bold uppercase text-mute">{row.label}</p>
            <p className={`mt-1 truncate text-sm font-bold ${row.value ? 'text-ink' : 'text-ash'}`}>
              {row.value ?? 'Chưa xác định'}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function RecommendationCard({
  kol,
  sameFitCount,
  selected,
  onSelect,
}: {
  kol: KolResultItem;
  sameFitCount: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const primaryPlatform = kol.platforms[0];

  return (
    <div
      className={`rounded-md border bg-canvas p-4 transition-colors ${
        selected ? 'border-ink shadow-sm' : 'border-hairline'
      }`}
    >
      <ActionButton
        type="button"
        onClick={onSelect}
        aria-label={`Xem trước ${kol.displayName}`}
        className="w-full text-left"
      >
      <div className="flex gap-3 sm:gap-4">
        <Avatar name={kol.displayName} src={kol.avatarUrl} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="truncate text-base font-bold text-ink">{kol.displayName}</h3>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {kol.categories.slice(0, 3).map((category) => (
                  <span key={category} className="rounded-full bg-surface-card px-2.5 py-1 text-[11px] font-bold text-ink">
                    {category}
                  </span>
                ))}
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-ink px-3 py-1.5 text-xs font-bold text-on-dark">
              Điểm phù hợp: {isScoreUnavailable(kol) ? '—' : `${kol.matchScore}/100`}
            </span>
          </div>

          <div className="mt-3 grid gap-1 text-sm text-body">
            <p className="truncate">
              {primaryPlatform
                ? `${formatPlatform(primaryPlatform.platform)}: ${formatCompact(primaryPlatform.followers)} người theo dõi · ER ${formatEngagement(primaryPlatform.engagementRate)}`
                : 'Chưa có nền tảng chính'}
            </p>
            <p className="truncate">
              Giá từ: {kol.priceFrom ? formatMinPrice(kol.priceFrom) : 'Liên hệ'} · Đánh giá {kol.rating?.toFixed(1) ?? 'Mới'} · {kol.completedBookingCount} booking
            </p>
            <p className="line-clamp-2 text-mute">Lý do: {kol.reason}</p>
            {sameFitCount > 0 && (
              <p className="text-xs font-bold text-mute">Cùng mức phù hợp với {sameFitCount} hồ sơ khác</p>
            )}
          </div>
        </div>
      </div>
      </ActionButton>
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-mute">{selected ? 'Đang xem trước' : 'Nhấn để xem trước'}</span>
        <Link
          href={kolDetailHref(kol)}
          onClick={(event) => event.stopPropagation()}
          className="btn-pin-secondary"
        >
          Xem hồ sơ
        </Link>
      </div>
    </div>
  );
}

function SelectedKolDetail({ kol, onSelect }: { kol: KolResultItem | null; onSelect: (kolId: number) => void }) {
  if (!kol) {
    return (
      <div className="rounded-md border border-dashed border-hairline bg-surface-soft p-5 text-sm text-mute">
        Chọn một KOL để xem chi tiết so sánh.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-bold uppercase text-mute">Đang chọn</p>
        <div className="mt-3 flex items-center gap-3">
          <Avatar name={kol.displayName} src={kol.avatarUrl} size="lg" />
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold text-ink">{kol.displayName}</h3>
            <p className="text-sm text-mute">Điểm phù hợp: {isScoreUnavailable(kol) ? '—' : `${kol.matchScore}/100`}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Metric label="Người theo dõi" value={formatCompact(totalFollowers(kol))} />
        <Metric label="Đánh giá" value={kol.rating ? kol.rating.toFixed(1) : 'Mới'} />
        <Metric label="Giá từ" value={kol.priceFrom ? formatMinPrice(kol.priceFrom) : 'Liên hệ'} />
        <Metric label="Booking" value={`${kol.completedBookingCount}`} />
      </div>

      <div>
        <p className="mb-2 text-xs font-bold uppercase text-mute">Nền tảng</p>
        <div className="space-y-2">
          {kol.platforms.length ? (
            kol.platforms.map((platform) => <PlatformRow key={`${kol.kolId}-${platform.platform}`} platform={platform} />)
          ) : (
            <p className="text-sm text-mute">Chưa có dữ liệu nền tảng.</p>
          )}
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-bold uppercase text-mute">Lý do phù hợp</p>
        <p className="rounded-md bg-surface-soft p-3 text-sm leading-6 text-body">{kol.reason}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link href={kolDetailHref(kol)} className="btn-pin-secondary">
          Xem chi tiết
        </Link>
        <ActionButton
          variant="accent"
          type="button"
          onClick={() => {
            onSelect(kol.kolId);
            document.getElementById('kol-detail')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }}
        >
          Xem trước
        </ActionButton>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-hairline bg-surface-soft p-3">
      <p className="text-[11px] font-bold uppercase text-mute">{label}</p>
      <p className="mt-1 truncate text-sm font-bold text-ink">{value}</p>
    </div>
  );
}

function PlatformRow({ platform }: { platform: KolRecommendationPlatform }) {
  return (
    <div className="rounded-md kol-surface bg-canvas p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="font-bold text-ink">{formatPlatform(platform.platform)}</p>
        <p className="text-sm font-bold text-mute">{formatCompact(platform.followers)}</p>
      </div>
      <p className="mt-1 text-sm text-mute">
        ER {formatEngagement(platform.engagementRate)}
        {platform.averageViews ? ` · ${formatCompact(platform.averageViews)} views` : ''}
      </p>
    </div>
  );
}

function EmptyResults({ title, body, actionLabel, onAction }: {
  title: string; body: string; actionLabel?: string; onAction?: () => void;
}) {
  return (
    <div className="flex min-h-[340px] flex-col items-center justify-center rounded-md border border-dashed border-hairline bg-canvas p-8 text-center">
      <Bot className="mb-4 h-10 w-10 text-mute" />
      <h3 className="font-display text-[20px] font-bold text-ink">{title}</h3>
      <p className="mt-2 max-w-[460px] text-sm leading-6 text-mute">{body}</p>
      {actionLabel && onAction && (
        <ActionButton type="button" onClick={onAction} variant="secondary" className="mt-5">
          {actionLabel}
        </ActionButton>
      )}
    </div>
  );
}

function Avatar({ name, src, size = 'md' }: { name: string; src?: string | null; size?: 'md' | 'lg' }) {
  const sizeClass = size === 'lg' ? 'h-14 w-14' : 'h-14 w-14 sm:h-16 sm:w-16';
  const [failed, setFailed] = useState(false);
  const resolvedSrc = !failed ? resolveMediaUrl(src) || null : null;
  return (
    <div className={`${sizeClass} shrink-0 overflow-hidden rounded-full bg-secondary-bg`}>
      {resolvedSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={resolvedSrc} alt={name} className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <div className="grid h-full w-full place-items-center bg-ink text-xl font-bold text-on-dark">
          {name[0]?.toUpperCase() ?? 'K'}
        </div>
      )}
    </div>
  );
}

function formatCurrency(value: number | null): string | null {
  if (value === null || value === undefined) return null;
  return formatMinPrice(value);
}

function formatNumber(value: number | null): string | null {
  if (value === null || value === undefined) return null;
  return new Intl.NumberFormat('vi-VN').format(value);
}

function formatCompact(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('vi-VN', {
    notation: 'compact',
    maximumFractionDigits: value >= 1_000_000 ? 1 : 0,
  }).format(value);
}

function formatEngagement(value?: number | null): string {
  return value == null ? 'N/A' : String(value);
}

function formatPlatform(value: string): string {
  const upper = value.toUpperCase();
  if (upper === 'TIKTOK') return 'TikTok';
  if (upper === 'YOUTUBE') return 'YouTube';
  if (upper === 'INSTAGRAM') return 'Instagram';
  if (upper === 'FACEBOOK') return 'Facebook';
  return value;
}

function totalFollowers(kol: KolResultItem): number {
  return kol.platforms.reduce((sum, platform) => sum + (platform.followers || 0), 0);
}

function nullablePrice(value: number | null): number {
  return value ?? Number.MAX_SAFE_INTEGER;
}

function kolDetailHref(kol: Pick<KolResultItem, 'slug' | 'kolId'>): string {
  const slug = kol.slug?.trim();
  return `/kol/${slug || kol.kolId}`;
}

type Snapshot = { history: ConversationHistoryItem[]; active: ConversationHistoryItem | null; expired: boolean };

function readSnapshot(userId: number): Snapshot {
  const saved = readAssistantCache(userId);
  if (!isRecord(saved)) return { history: [], active: null, expired: false };
  const history = (Array.isArray(saved.history) ? saved.history : [])
    .map(normalizeConversationHistoryItem)
    .filter((item): item is ConversationHistoryItem => item !== null && !hasExpired(item))
    .sort((a, b) => b.lastActivityAt - a.lastActivityAt).slice(0, MAX_CONVERSATIONS);
  const active = history.find((item) => item.conversationId === saved.activeConversationId) ?? null;
  return { history, active, expired: !active && (saved.expired === true || typeof saved.activeConversationId === 'string') };
}

function saveSnapshot(userId: number, snapshot: Snapshot) {
  writeAssistantCache(userId, { history: snapshot.history, activeConversationId: snapshot.active?.conversationId ?? null, expired: snapshot.expired });
}

function hasExpired(item: ConversationHistoryItem) {
  return isConversationExpired(item.createdAt, item.lastActivityAt, Date.now(), item.expiresAt);
}

function parseExpiry(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|\+00:00)$/.test(value)) return undefined;
  const deadline = Date.parse(value);
  return Number.isFinite(deadline) ? deadline : undefined;
}

const RESET_MESSAGES: Record<ResetReason, string> = {
  unavailable: 'Phiên đã lưu không còn khả dụng.',
  expired: 'Phiên đã hết hạn.',
  evicted: 'Phiên đã bị đóng.',
  notFound: 'Không tìm thấy phiên.',
};

function getResetReason(error: unknown): ResetReason | undefined {
  if (!(error instanceof ApiError) || error.status !== 404) return;
  switch (error.errorCode) {
    case 'CONVERSATION_EXPIRED': return 'expired';
    case 'CONVERSATION_EVICTED': return 'evicted';
    case 'CONVERSATION_NOT_FOUND': return 'notFound';
  }
}

function classifyChatError(error: unknown): { message: string; retryable?: boolean } {
  if (error instanceof ApiError) {
    if (error.status === 401) return { message: 'Không xác thực được yêu cầu. Hãy kiểm tra phiên đăng nhập.' };
    if (error.status === 403) return { message: 'Tài khoản không có quyền gửi yêu cầu này.' };
    if (error.status === 400 || error.status === 422) return { message: 'Yêu cầu chưa hợp lệ. Hãy kiểm tra nội dung.' };
    const interruptedConnection = error.kind === 'network' && (error.status === 0 || (error.status >= 200 && error.status < 300));
    if (error.kind !== 'aborted' && (interruptedConnection || (error.status >= 500 && error.status < 600))) {
      return { message: 'Chưa nhận được kết quả. Yêu cầu trước có thể đã được xử lý.', retryable: true };
    }
  }
  return { message: 'Không nhận được phản hồi hợp lệ. Bạn có thể bắt đầu phiên mới nếu không thể tiếp tục.' };
}

function normalizeConversationHistoryItem(value: unknown): ConversationHistoryItem | null {
  if (!isRecord(value) || typeof value.conversationId !== 'string' || !value.conversationId.trim() ||
      typeof value.createdAt !== 'number' || typeof value.lastActivityAt !== 'number') {
    return null;
  }

  const messages = Array.isArray(value.messages)
    ? value.messages.map(normalizeMessage).filter((message): message is Message => message !== null)
    : [];
  const recommendations = Array.isArray(value.recommendations)
    ? value.recommendations
        .map(normalizeRecommendation)
        .filter((recommendation): recommendation is KolRecommendationItem => recommendation !== null)
    : [];
  const selectedKolId = typeof value.selectedKolId === 'number' ? value.selectedKolId : null;
  const resultState = value.resultState === 'clarifying' ? 'clarifying' : recommendations.length ? 'results' : 'empty';
  const title = typeof value.title === 'string' && value.title.trim()
    ? value.title.trim()
    : getConversationTitle(messages);

  return {
    conversationId: value.conversationId,
    title,
    createdAt: value.createdAt,
    lastActivityAt: value.lastActivityAt,
    expiresAt: typeof value.expiresAt === 'number' && Number.isFinite(value.expiresAt) ? value.expiresAt : undefined,
    resultState,
    messages,
    criteria: normalizeCriteria(value.criteria),
    recommendations,
    selectedKolId,
  };
}

function normalizeMessage(value: unknown): Message | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.content !== 'string' ||
    (value.role !== 'user' && value.role !== 'assistant')
  ) {
    return null;
  }

  const clarificationQuestions = Array.isArray(value.clarificationQuestions)
    ? value.clarificationQuestions.filter((question): question is string => typeof question === 'string')
    : undefined;

  return {
    id: value.id,
    role: value.role,
    content: value.content,
    clarificationQuestions,
  };
}

function normalizeRecommendation(value: unknown): KolRecommendationItem | null {
  if (
    !isRecord(value) ||
    typeof value.kolId !== 'number' ||
    typeof value.displayName !== 'string' ||
    typeof value.matchScore !== 'number'
  ) {
    return null;
  }

  return {
    kolId: value.kolId,
    slug: nullableString(value.slug),
    displayName: value.displayName,
    avatarUrl: nullableString(value.avatarUrl),
    categories: Array.isArray(value.categories)
      ? value.categories.filter((category): category is string => typeof category === 'string')
      : [],
    platforms: Array.isArray(value.platforms)
      ? value.platforms
          .map(normalizeRecommendationPlatform)
          .filter((platform): platform is KolRecommendationPlatform => platform !== null)
      : [],
    priceFrom: nullableNumber(value.priceFrom),
    rating: nullableNumber(value.rating),
    completedBookingCount: nullableNumber(value.completedBookingCount) ?? 0,
    matchScore: value.matchScore,
    reason: typeof value.reason === 'string' ? value.reason : '',
    reasonCodes: Array.isArray(value.reasonCodes)
      ? value.reasonCodes.filter((code): code is string => typeof code === 'string')
      : [],
  };
}

function normalizeRecommendationPlatform(value: unknown): KolRecommendationPlatform | null {
  if (!isRecord(value) || typeof value.platform !== 'string') return null;

  return {
    platform: value.platform,
    profileUrl: nullableString(value.profileUrl),
    followers: nullableNumber(value.followers) ?? 0,
    engagementRate: nullableNumber(value.engagementRate),
    averageViews: nullableNumber(value.averageViews),
  };
}

function normalizeCriteria(value: unknown): KolSearchCriteria {
  if (!isRecord(value)) return EMPTY_CRITERIA;

  return {
    category: nullableString(value.category),
    platforms: Array.isArray(value.platforms)
      ? value.platforms.filter((platform): platform is string => typeof platform === 'string')
      : [],
    minFollowers: nullableNumber(value.minFollowers),
    maxFollowers: nullableNumber(value.maxFollowers),
    minBudget: nullableNumber(value.minBudget),
    maxBudget: nullableNumber(value.maxBudget),
    location: nullableString(value.location),
    gender: nullableString(value.gender),
    campaignGoal: nullableString(value.campaignGoal),
    serviceType: nullableString(value.serviceType),
  };
}

function getConversationTitle(messages: Message[]): string {
  const firstUserMessage = messages.find((message) => message.role === 'user')?.content.trim();
  if (!firstUserMessage) return 'Cuộc trò chuyện AI';
  return firstUserMessage.length > 72 ? `${firstUserMessage.slice(0, 69)}...` : firstUserMessage;
}

function formatConversationTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Chưa rõ thời gian';

  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function nullableNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
