import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

/**
 * OpenRouter provider. The API key lives only in the server environment
 * (OPENROUTER_API_KEY) and is never exposed to the browser.
 */
export function createOpenRouterProvider(apiKey: string, referer?: string) {
  return createOpenAICompatible({
    name: "openrouter",
    baseURL: "https://openrouter.ai/api/v1",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "HTTP-Referer": referer ?? "https://step-1.lovable.app",
      "X-Title": "Anjar AI",
    },
  });
}

/** Very small in-memory rate limiter (per user, sliding window). */
const hits = new Map<string, number[]>();

export function rateLimit(key: string, limit = 20, windowMs = 60_000) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return { ok: false as const, retryAfter: Math.ceil((windowMs - (now - recent[0]!)) / 1000) };
  }
  recent.push(now);
  hits.set(key, recent);
  return { ok: true as const, retryAfter: 0 };
}
