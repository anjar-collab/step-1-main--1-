type InferenceMessage = { role: string; content: unknown };

const DEFAULT_HF_MODEL = "meta-llama/Llama-3.3-70B-Instruct";
const MAX_INPUT_CHARS = 22_000;

function textContent(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value
    .map((part) => {
      if (!part || typeof part !== "object") return "";
      const text = (part as { text?: unknown }).text;
      return typeof text === "string" ? text : "";
    })
    .join("");
}

export function extractHuggingFaceText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || !choices[0] || typeof choices[0] !== "object") return null;
  const message = (choices[0] as { message?: unknown }).message;
  if (!message || typeof message !== "object") return null;
  const text = textContent((message as { content?: unknown }).content).trim();
  return text ? text.slice(0, 24_000) : null;
}

/** Optional server-side fallback. Missing credentials and provider outages never block chat. */
export async function generateHuggingFaceFallback(
  system: string,
  messages: InferenceMessage[],
  requestSignal: AbortSignal,
): Promise<string | null> {
  const token = process.env["HF_TOKEN"];
  if (!token) return null;

  const configuredModel = process.env["HF_MODEL"]?.trim();
  const model = configuredModel && /^[a-zA-Z0-9._/-]+(?::[a-zA-Z0-9._-]+)?$/.test(configuredModel)
    ? configuredModel
    : DEFAULT_HF_MODEL;
  let remaining = MAX_INPUT_CHARS;
  const compactMessages = messages.slice(-16).flatMap((message) => {
    if (message.role !== "user" && message.role !== "assistant" && message.role !== "system") return [];
    const content = textContent(message.content).trim();
    if (!content || remaining <= 0) return [];
    const limited = content.slice(-Math.min(content.length, remaining));
    remaining -= limited.length;
    return [{ role: message.role, content: limited }];
  });
  const payloadMessages = [
    { role: "system", content: system.slice(0, 4_000) },
    ...compactMessages,
  ];

  try {
    const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(35_000)]);
    const response = await fetch("https://router.huggingface.co/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model, messages: payloadMessages, max_tokens: 1200 }),
      signal,
    });
    if (!response.ok) return null;
    return extractHuggingFaceText(await response.json());
  } catch {
    if (requestSignal.aborted) throw new Error("Aborted");
    return null;
  }
}