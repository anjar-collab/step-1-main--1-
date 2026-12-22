import { authenticateRequest, jsonResponse } from "@/lib/api-auth.server";
import { createFileRoute } from "@tanstack/react-router";

const STT_MODEL = "openai/gpt-4o-mini-transcribe";
const MAX_BYTES = 20 * 1024 * 1024;

export const Route = createFileRoute("/api/stt")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = await authenticateRequest(request);
        if (!auth.ok) return auth.response;

        const apiKey = process.env["LOVABLE_API_KEY"];
        if (!apiKey) return jsonResponse({ error: "Layanan suara belum tersedia." }, 500);

        let file: File | null = null;
        try {
          const form = await request.formData();
          const value = form.get("audio");
          if (value instanceof File) file = value;
        } catch {
          return jsonResponse({ error: "Audio tidak valid." }, 400);
        }

        if (!file || file.size < 2048) {
          return jsonResponse({ error: "Rekaman kosong. Coba bicara lagi." }, 400);
        }
        if (file.size > MAX_BYTES) {
          return jsonResponse({ error: "Rekaman terlalu panjang." }, 413);
        }

        const upstream = new FormData();
        upstream.append("model", STT_MODEL);
        upstream.append("file", file, "recording.wav");

        try {
          const response = await fetch(
            "https://ai.gateway.lovable.dev/v1/audio/transcriptions",
            {
              method: "POST",
              headers: { Authorization: `Bearer ${apiKey}` },
              body: upstream,
            },
          );

          if (!response.ok) {
            const detail = await response.text().catch(() => "");
            console.error("STT gagal", { status: response.status, detail: detail.slice(0, 500) });
            return jsonResponse(
              { error: "Transkripsi gagal. Coba lagi." },
              response.status === 429 ? 429 : 502,
            );
          }

          const data = (await response.json()) as { text?: string };
          return jsonResponse({ text: (data.text ?? "").trim() }, 200);
        } catch (error) {
          console.error("STT error", String(error));
          return jsonResponse({ error: "Transkripsi gagal. Coba lagi." }, 502);
        }
      },
    },
  },
});