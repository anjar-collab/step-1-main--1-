import { authenticateRequest, jsonResponse } from "@/lib/api-auth.server";
import { clamp, VOICES } from "@/lib/voice";
import { createFileRoute } from "@tanstack/react-router";

const TTS_MODEL = "openai/gpt-4o-mini-tts";
const MAX_INPUT = 3000;

export const Route = createFileRoute("/api/tts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = await authenticateRequest(request);
        if (!auth.ok) return auth.response;

        const body = (await request.json()) as {
          text?: string;
          voice?: string;
          speed?: number;
        };
        const text = (body.text ?? "").trim();
        if (!text) return jsonResponse({ error: "Teks kosong." }, 400);
        if (text.length > MAX_INPUT) return jsonResponse({ error: "Teks terlalu panjang." }, 400);

        const voice = VOICES.some((v) => v.id === body.voice) ? body.voice! : "alloy";
        const speed = clamp(typeof body.speed === "number" ? body.speed : 1, 0.25, 4);

        const apiKey = process.env["LOVABLE_API_KEY"];
        if (!apiKey) {
          return jsonResponse(
            { error: "Layanan suara server belum tersedia.", fallback: true },
            503,
          );
        }

        try {
          const response = await fetch("https://ai.gateway.lovable.dev/v1/audio/speech", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model: TTS_MODEL,
              input: text,
              voice,
              speed,
              instructions:
                "Bicaralah dalam bahasa Indonesia seperti manusia sungguhan yang ramah dan hangat. Gunakan intonasi alami, tempo santai, jeda wajar di koma dan titik, tekankan kata penting, hindari nada datar atau seperti robot.",
              stream_format: "sse",
              response_format: "pcm",
            }),
            signal: request.signal,
          });

          if (!response.ok || !response.body) {
            const detail = await response.text().catch(() => "");
            console.error("TTS gagal", { status: response.status, detail: detail.slice(0, 500) });
            const isQuota = response.status === 402 || response.status === 403 || response.status === 404;
            return jsonResponse(
              {
                error: isQuota
                  ? "Kuota suara server habis — memakai suara perangkat."
                  : "Suara AI server sedang bermasalah — memakai suara perangkat.",
                fallback: true,
              },
              response.status === 429 ? 429 : 503,
            );
          }

          return new Response(response.body, {
            headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
          });
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          console.error("TTS error", String(error));
          return jsonResponse(
            { error: "Suara AI server sedang bermasalah — memakai suara perangkat.", fallback: true },
            503,
          );
        }
      },
    },
  },
});