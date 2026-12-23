type InferenceMessage = { role: string; content: unknown };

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

export function extractPollinationsText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;

  const choices = (payload as { choices?: unknown }).choices;
  if (Array.isArray(choices) && choices[0] && typeof choices[0] === "object") {
    const message = (choices[0] as { message?: unknown }).message;
    if (message && typeof message === "object") {
      const content = textContent((message as { content?: unknown }).content).trim();
      if (content) return content.slice(0, 24_000);
    }
  }

  const text = textContent((payload as { response?: unknown }).response).trim();
  return text ? text.slice(0, 24_000) : null;
}

export async function generatePollinationsFallback(
  system: string,
  messages: InferenceMessage[],
  requestSignal: AbortSignal,
): Promise<string | null> {
  let remaining = 22_000;
  const compactMessages = messages.slice(-16).flatMap((message) => {
    if (message.role !== "user" && message.role !== "assistant") return [];
    const content = textContent(message.content).trim();
    if (!content || remaining <= 0) return [];
    const limited = content.slice(-Math.min(content.length, remaining));
    remaining -= limited.length;
    return [{ role: message.role, content: limited }];
  });

  try {
    const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(35_000)]);
    const headers = new Headers({ "Content-Type": "application/json" });
    const apiKey = process.env["POLLINATIONS_API_KEY"]?.trim();
    if (apiKey) headers.set("Authorization", `Bearer ${apiKey}`);

    const response = await fetch("https://text.pollinations.ai/openai", {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: "openai",
        messages: [
          { role: "system", content: system.slice(0, 4_000) },
          ...compactMessages,
        ],
        max_tokens: 1200,
        temperature: 0.7,
      }),
      signal,
    });
    if (!response.ok) return null;
    return extractPollinationsText(await response.json());
  } catch {
    if (requestSignal.aborted) throw new Error("Aborted");
    return null;
  }
}
