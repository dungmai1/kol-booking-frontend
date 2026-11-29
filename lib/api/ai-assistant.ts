import { api, ApiError } from './client';

export interface KolSearchCriteria {
  category: string | null;
  platforms: string[];
  minFollowers: number | null;
  maxFollowers: number | null;
  minBudget: number | null;
  maxBudget: number | null;
  location: string | null;
  gender: string | null;
  campaignGoal: string | null;
  serviceType: string | null;
}

export interface KolRecommendationPlatform {
  platform: string;
  profileUrl?: string | null;
  followers: number;
  engagementRate?: number | null;
  averageViews?: number | null;
}

export interface KolRecommendationItem {
  kolId: number;
  displayName: string;
  avatarUrl?: string | null;
  categories: string[];
  platforms: KolRecommendationPlatform[];
  priceFrom: number | null;
  rating: number | null;
  completedBookingCount: number;
  matchScore: number;
  reason: string;
  slug?: string | null;
  /** Backend-rendered codes (SCORE_UNAVAILABLE, SAME_FIT, BUDGET_IN_RANGE, …); additive. */
  reasonCodes?: string[];
}

/** Structured-search criteria block — same validation for required (hard filter) and preferred (soft). */
export interface AiSearchCriteriaInput {
  categorySlug?: string | null;
  platforms?: string[] | null;
  minFollowers?: number | null;
  maxFollowers?: number | null;
  minBudgetVnd?: number | null;
  maxBudgetVnd?: number | null;
  city?: string | null;
  country?: string | null;
  gender?: string | null;
  serviceType?: string | null;
}

export interface AiSearchRequest extends AiSearchCriteriaInput {
  goal?: string | null;
  limit?: number | null;
  /** Soft preferences: never filters, only feeds scoring. Null keeps old behaviour. */
  preferred?: AiSearchCriteriaInput | null;
}

/** Criteria echo with decimal strings (followers/VND) to preserve precision in JS. */
export interface AiPublicCriteria {
  categorySlug?: string | null;
  platforms?: string[] | null;
  minFollowers?: string | null;
  maxFollowers?: string | null;
  minBudgetVnd?: string | null;
  maxBudgetVnd?: string | null;
  city?: string | null;
  country?: string | null;
  gender?: string | null;
  serviceType?: string | null;
  goal?: string | null;
}

export interface AiMatchedChannel {
  channelId: number;
  platform: string;
  profileUrl: string | null;
  followers: number;
  engagementRate: number | null;
  verified: boolean;
}

export interface AiMatchedPackage {
  packageId: number;
  type: string;
  platform: string;
  price: number;
}

export interface AiRecommendationExplanation {
  scoreVersion: string;
  score: number | null;
  coverage: number | null;
  tied: boolean;
  reasonCodes: string[];
  missingSignals: string[];
  reason: string;
}

/** Structured-search match. `matchScore` is null when no scorable signal has data. */
export interface AiKolMatch {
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
  matchedChannel: AiMatchedChannel | null;
  matchedPackage: AiMatchedPackage | null;
  coverage: number | null;
  explanation: AiRecommendationExplanation | null;
}

export interface AiSearchResponse {
  criteria: AiPublicCriteria;
  matches: AiKolMatch[];
  hasMore: boolean;
  rankingScope: string;
}

/** Phase-3 planning block on chat responses (schemaVersion 2), additive. */
export interface AiChatResult {
  type: string;
  criteriaState: {
    required: AiPublicCriteria | null;
    preferred: AiPublicCriteria | null;
    clarificationSlots: string[];
    selectedIds: string[];
    brief: Record<string, string>;
  };
  structuredFallbackAvailable: boolean;
  matches: AiKolMatch[];
  hasMore: boolean;
  rankingScope: string | null;
}

export interface AiChatRequest {
  conversationId: string | null;
  message: string;
  /** 2 asks Spring for the richer `result` block; the live backend at 2d88302 returns 500 for it, so we stay on v1 until backend fixes it. */
  schemaVersion?: number;
}

export interface AiChatResponse {
  conversationId: string;
  expiresAt?: string;
  reply: string;
  intent: string;
  criteria: KolSearchCriteria;
  recommendations: KolRecommendationItem[];
  needClarification: boolean;
  clarificationQuestions: string[];
  result?: AiChatResult | null;
}

export interface AiHealthResponse {
  status: string;
  service: string;
}

export const aiAssistantApi = {
  async health(signal?: AbortSignal): Promise<AiHealthResponse> {
    const data = await api.get<AiHealthResponse>('/ai-assistant/health', { signal, authenticated: false });
    if (typeof data?.status !== 'string' || !data.status.trim()) {
      throw new ApiError(200, null, 'Không xác định được trạng thái dịch vụ.', 'malformed');
    }
    return data;
  },

  async chat(data: AiChatRequest, signal?: AbortSignal): Promise<AiChatResponse> {
    const reply = await api.post<AiChatResponse>('/ai-assistant/chat', data, { signal, retryUnauthorized: false });
    if (typeof reply?.conversationId !== 'string' || !reply.conversationId.trim() || typeof reply.reply !== 'string') {
      throw new ApiError(200, null, 'Phản hồi AI không hợp lệ.', 'malformed');
    }
    return reply;
  },

  async search(data: AiSearchRequest, signal?: AbortSignal): Promise<AiSearchResponse> {
    const reply = await api.post<AiSearchResponse>('/ai-assistant/search', data, { signal, retryUnauthorized: false });
    if (!reply || typeof reply !== 'object' || !Array.isArray(reply.matches)) {
      throw new ApiError(200, null, 'Phản hồi tìm kiếm không hợp lệ.', 'malformed');
    }
    return reply;
  },
};
