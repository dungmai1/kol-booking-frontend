const CACHE_PREFIX = 'kol_ai_assistant:v2:';
const LEGACY_KEYS = ['kol_ai_assistant_conversation_id', 'kol_ai_assistant_conversation_history'];
const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_CONVERSATIONS = 10;

export function conversationExpiresAt(createdAt: number, lastActivityAt: number, serverDeadline?: number) {
  return serverDeadline ?? Math.min(createdAt + 7 * DAY_MS, lastActivityAt + DAY_MS);
}

export function isConversationExpired(createdAt: number, lastActivityAt: number, now = Date.now(), serverDeadline?: number) {
  return !Number.isFinite(createdAt) || !Number.isFinite(lastActivityAt) ||
    createdAt > lastActivityAt || lastActivityAt > now ||
    now >= conversationExpiresAt(createdAt, lastActivityAt, serverDeadline);
}

export function readAssistantCache(userId: number): unknown {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${userId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeAssistantCache(userId: number, value: unknown) {
  try {
    localStorage.setItem(`${CACHE_PREFIX}${userId}`, JSON.stringify(value));
  } catch {
    // Active workspace still works if local storage is unavailable.
  }
}

export function discardLegacyAssistantCache() {
  try {
    LEGACY_KEYS.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Never read legacy snapshots: their owner is unknown.
  }
}

export function clearAssistantCaches() {
  discardLegacyAssistantCache();
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(CACHE_PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // Do not block sign-out when storage is unavailable.
  }
}
