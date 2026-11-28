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
}

export interface AiChatRequest {
  conversationId: string | null;
  message: string;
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
};
