import { createOpenRouterProvider, rateLimit } from "@/lib/openrouter.server";
import { extractFileText, isNativelySupported } from "@/lib/file-extract.server";
import {
  gatewayImageSize,
  generateComfyImage,
  imageDimensions,
  imagePrompt,
  normalizeImageOptions,
} from "@/lib/image-generation.server";
import { resolveMode } from "@/lib/models";
import { needsWebSearch, webContext } from "@/lib/web-search.server";
import { createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";
import { generateHuggingFaceFallback } from "@/lib/huggingface.server";
import { generatePollinationsFallback } from "@/lib/pollinations.server";
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  smoothStream,
  streamText,
  type UIMessage,
} from "ai";

type ChatBody = {
  messages?: UIMessage[];
  conversationId?: string;
  mode?: string;
  projectInstructions?: string | null;
  imageOptions?: unknown;
};

export const GUEST_QUESTION_LIMIT = 5;

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Turns raw provider/network failures into a message that is safe to show. */
export function friendlyError(error: unknown): string {
  const detail = error as { message?: string; statusCode?: number; responseBody?: string } | null;
  const raw = [
    typeof error === "string" ? error : (detail?.message ?? ""),
    detail?.statusCode ? String(detail.statusCode) : "",
    detail?.responseBody ?? "",
  ].join(" ");
  const text = raw.toLowerCase();
  if (
    text.includes("402") ||
    text.includes("payment required") ||
    text.includes("payment_required") ||
    text.includes("credit")
  ) {
    return "Kredit OpenRouter habis. Tambahkan kredit di akun OpenRouter untuk memakai model berbayar.";
  }
  if (text.includes("429") || text.includes("rate limit") || text.includes("rate_limit") || text.includes("too many")) {
    return "Terlalu banyak permintaan. Tunggu beberapa detik lalu coba lagi.";
  }
  if (text.includes("abort")) return "Permintaan dibatalkan.";
  if (text.includes("timeout") || text.includes("etimedout")) {
    return "AI terlalu lama merespons. Silakan coba lagi.";
  }
  if (text.includes("fetch failed") || text.includes("network") || text.includes("econnreset")) {
    return "Koneksi ke layanan AI terputus. Periksa jaringan lalu coba lagi.";
  }
  if (text.includes("401") || text.includes("403") || text.includes("unauthorized")) {
    return "Akses ke OpenRouter ditolak. Periksa kembali OPENROUTER_API_KEY di server.";
  }
  return "AI gagal menjawab saat ini. Silakan coba lagi.";
}

function textOf(message: UIMessage) {
  return (message.parts ?? [])
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("")
    .trim();
}

/**
 * Providers only ingest images and PDFs natively. Every other attachment is
 * converted to text server-side so the model can actually read its content.
 */
function prepareMessages(messages: UIMessage[]): UIMessage[] {
  return messages.map((message) => {
    const source = (message.parts ?? []) as UIMessage["parts"];
    const parts = source.flatMap((part): UIMessage["parts"] => {
      if (part.type !== "file") return [part];
      const file = part as { mediaType?: string; filename?: string; url: string };
      if (isNativelySupported(file.mediaType)) return [part];
      const text = extractFileText(file);
      if (text) return [{ type: "text" as const, text }];
      return [
        {
          type: "text" as const,
          text: `Lampiran "${file.filename ?? "file"}" (${file.mediaType ?? "tidak dikenal"}) tidak dapat dibaca. Beri tahu pengguna format ini belum didukung.`,
        },
      ];
    });
    return { ...message, parts } as UIMessage;
  });
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
        if (!token) return json({ error: "Anda harus masuk terlebih dahulu." }, 401);

        const supabaseUrl = process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"];
        const supabaseKey =
          process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
        if (!supabaseUrl || !supabaseKey) return json({ error: "Backend belum dikonfigurasi." }, 500);

        const supabase = createClient(supabaseUrl, supabaseKey, {
          global: { headers: { Authorization: `Bearer ${token}`, apikey: supabaseKey } },
          auth: { persistSession: false, autoRefreshToken: false },
        });

        const { data: userData, error: userError } = await supabase.auth.getUser(token);
        const user = userData?.user;
        if (userError || !user) return json({ error: "Sesi tidak valid. Silakan masuk lagi." }, 401);

        const body = (await request.json()) as ChatBody;
        const messages = body.messages;
        if (!Array.isArray(messages) || messages.length === 0) {
          return json({ error: "Pesan kosong." }, 400);
        }
        if (messages.length > 200) return json({ error: "Percakapan terlalu panjang." }, 400);
        if (body.mode != null && typeof body.mode !== "string") {
          return json({ error: "Mode tidak valid." }, 400);
        }
        if (body.conversationId != null && typeof body.conversationId !== "string") {
          return json({ error: "Percakapan tidak valid." }, 400);
        }

        const limited = rateLimit(user.id);
        if (!limited.ok) {
          return json(
            { error: `Terlalu banyak permintaan. Coba lagi dalam ${limited.retryAfter} detik.` },
            429,
          );
        }

        const apiKey = process.env["OPENROUTER_API_KEY"];

        // Run all lookups in parallel to cut time-to-first-token.
        const [guestCount, profileRes, memoriesRes] = await Promise.all([
          user.is_anonymous === true
            ? supabase
                .from("messages")
                .select("id", { count: "exact", head: true })
                .eq("user_id", user.id)
                .eq("role", "user")
                .then((r) => r.count ?? 0)
            : Promise.resolve(0),
          supabase.from("profiles").select("memory_enabled, display_name").eq("id", user.id).maybeSingle(),
          supabase.from("memories").select("content").eq("enabled", true).limit(30),
        ]);
        if (user.is_anonymous === true && guestCount >= GUEST_QUESTION_LIMIT) {
          return json(
            {
              error: `Batas ${GUEST_QUESTION_LIMIT} pertanyaan untuk mode tamu sudah tercapai. Masuk dengan Google atau daftar akun untuk melanjutkan.`,
            },
            403,
          );
        }
        const profile = profileRes.data;
        const memories = memoriesRes.data;
        let memoryBlock = "";
        if (profile?.memory_enabled !== false && memories?.length) {
          memoryBlock = `\n\nHal yang diizinkan pengguna untuk diingat:\n${memories
            .map((m: { content: string }) => `- ${m.content}`)
            .join("\n")}`;
        }

        const hasImage = messages.some((m) =>
          (m.parts ?? []).some(
            (p) => p.type === "file" && (p as { mediaType?: string }).mediaType?.startsWith("image/"),
          ),
        );
        const mode = hasImage ? resolveMode("vision") : resolveMode(body.mode);
        const lastText = textOf(messages[messages.length - 1]!);
        const wantsImage =
          !hasImage &&
          /\b(buat(kan)?|bikin(kan)?|gambarkan|generate|create|draw|lukis(kan)?)\b[^.?!]{0,40}\b(gambar|foto|ilustrasi|logo|poster|wallpaper|image|picture|lukisan)\b/i.test(lastText);
        const imageOptions = normalizeImageOptions(body.imageOptions);
        const imagePromptText = imagePrompt(lastText, imageOptions);
        const imageSize = imageDimensions(imageOptions.aspect);
        const liveBlock = wantsImage ? "" : needsWebSearch(lastText) ? await webContext(lastText) : "";
        const system = [
          "Kamu adalah Anjar AI, asisten AI serbaguna yang cepat, akurat, dan ramah.",
          "Jawab dalam bahasa yang dipakai pengguna. Gunakan markdown, tabel, dan blok kode bila membantu.",
          "Jangan pernah menampilkan proses berpikir internalmu.",
          hasImage
            ? "Pengguna mengirim foto. Amati SETIAP foto dengan teliti (teks, angka, soal, objek, detail), lalu kerjakan persis sesuai permintaan pengguna. Jika ada beberapa foto, bahas satu per satu. Jika soal, selesaikan langkah demi langkah. Jika foto dikirim tanpa pertanyaan, jelaskan isinya dan tawarkan bantuan."
            : "",
          "Jika sebuah kemampuan belum tersedia, katakan terus terang dan jangan mengarang hasil.",
          profile?.display_name ? `Nama pengguna: ${profile.display_name}.` : "",
          body.projectInstructions ? `Instruksi project: ${body.projectInstructions}` : "",
          memoryBlock,
          liveBlock,
          `Tanggal hari ini: ${new Date().toLocaleDateString("id-ID", { dateStyle: "full", timeZone: "Asia/Makassar" })}.`,
        ]
          .filter(Boolean)
          .join("\n");

        const conversationId = body.conversationId;
        const lastMessage = messages[messages.length - 1]!;

        if (conversationId && lastMessage.role === "user") {
          const saveUser = () => supabase.from("messages").insert({
            conversation_id: conversationId,
            user_id: user.id,
            role: "user",
            content: textOf(lastMessage),
            parts: lastMessage.parts as unknown as never,
            client_id: lastMessage.id,
          });
          // New chats may still be creating their conversation row: retry once.
          void saveUser().then(async ({ error }) => {
            if (!error) return;
            await new Promise((r) => setTimeout(r, 1500));
            const retry = await saveUser();
            if (retry.error) console.error("Gagal menyimpan pesan pengguna", retry.error);
          });
        }

        const gateway = createOpenRouterProvider(apiKey, new URL(request.url).origin);
        const modelMessages = await convertToModelMessages(prepareMessages(messages));

        const stream = createUIMessageStream<UIMessage>({
          originalMessages: messages,
          onError: (error) => {
            console.error("AI stream error", error);
            return friendlyError(error);
          },
          execute: async ({ writer }) => {
            const textId = crypto.randomUUID();
            const lovableImgKey = process.env["LOVABLE_API_KEY"];
            if (wantsImage) {
              // Try configured ComfyUI first, then the existing managed and keyless providers.
              let image = await generateComfyImage(imagePromptText, imageOptions, request.signal);
              if (lovableImgKey) {
                try {
                  if (!image) {
                  const res = await fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
                    method: "POST",
                    headers: { Authorization: `Bearer ${lovableImgKey}`, "Content-Type": "application/json" },
                    body: JSON.stringify({
                      model: "openai/gpt-image-2.5-flare",
                      prompt: imagePromptText,
                      size: gatewayImageSize(imageOptions.aspect),
                    }),
                    signal: request.signal,
                  });
                  if (res.ok) {
                    const data = (await res.json()) as { data?: { b64_json?: string }[] };
                    const b64 = data.data?.[0]?.b64_json;
                    if (b64) image = { url: `data:image/png;base64,${b64}`, mediaType: "image/png", source: "Lovable AI" };
                  } else {
                    console.error("Sumber gambar 1 gagal", res.status);
                  }
                  }
                } catch (error) {
                  if (request.signal.aborted) throw error;
                }
              }
              for (const model of ["flux", "turbo"]) {
                if (image) break;
                try {
                  const seed = Math.floor(Math.random() * 1e9);
                  const res = await fetch(
                    `https://image.pollinations.ai/prompt/${encodeURIComponent(imagePromptText.slice(0, 900))}?width=${imageSize.width}&height=${imageSize.height}&nologo=true&model=${model}&seed=${seed}`,
                    { signal: request.signal },
                  );
                  const type = res.headers.get("content-type") ?? "";
                  if (res.ok && type.startsWith("image/")) {
                    const bytes = new Uint8Array(await res.arrayBuffer());
                    let bin = "";
                    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
                    image = { url: `data:${type};base64,${btoa(bin)}`, mediaType: type, source: `Pollinations (${model})` };
                  }
                } catch (error) {
                  if (request.signal.aborted) throw error;
                }
              }
              if (!image) throw new Error("Semua sumber gambar sedang sibuk");
              const b64url = image;
              writer.write({ type: "file", url: b64url.url, mediaType: b64url.mediaType });
              writer.write({ type: "text-start", id: textId });
              writer.write({ type: "text-delta", id: textId, delta: "Ini gambar yang kamu minta. Mau diubah atau dibuat versi lain?" });
              writer.write({ type: "text-end", id: textId });
              void supabase.from("api_usage").insert({ user_id: user.id, feature: "image", model: b64url.source, success: true });
              return;
            }
            let started = false;
            let usedModel = mode.model;

            // Stream text deltas manually so a failure before the first token
            // can transparently fall back to the secondary model.
            const pump = async (modelId: string) => {
              usedModel = modelId;
              let streamError: unknown = null;
              const result = streamText({
                model: gateway(modelId),
                system,
                messages: modelMessages,
                abortSignal: request.signal,
                experimental_transform: smoothStream({ delayInMs: 12, chunking: "word" }),
                onError: ({ error }) => {
                  streamError = error;
                },
              });
              for await (const part of result.fullStream) {
                if (part.type === "error") throw part.error;
                if (part.type !== "text-delta" || !part.text) continue;
                if (!started) {
                  started = true;
                  writer.write({ type: "text-start", id: textId });
                }
                writer.write({ type: "text-delta", id: textId, delta: part.text });
              }
              if (streamError) throw streamError;
            };

            // Try every candidate until one answers, so the user always gets a reply.
            const chain = apiKey
              ? [
                  mode.model,
                  mode.fallback,
                  ...(hasImage
                    ? ["google/gemma-4-26b-a4b-it:free", "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"]
                    : [
                        "nvidia/nemotron-3.5-lightning:free",
                        "nvidia/nemotron-3-super-120b-a12b:free",
                        "google/gemma-4-31b-it:free",
                        "thinkingmachines/inkling:free",
                        "poolside/laguna-s-2.1:free",
                      ]),
                ].filter((v, i, arr) => arr.indexOf(v) === i)
              : [];
            let lastError: unknown = null;
            for (const modelId of chain) {
              try {
                await pump(modelId);
                if (started) break;
              } catch (error) {
                lastError = error;
                if (started || request.signal.aborted) throw error;
                console.error("Model gagal, mencoba berikutnya", modelId, String(error).slice(0, 200));
              }
            }
            // Optional Hugging Face fallback is text-only and never receives image-only requests.
            if (!started && !request.signal.aborted && !hasImage) {
              try {
                const answer = await generateHuggingFaceFallback(
                  system,
                  modelMessages as unknown as { role: string; content: unknown }[],
                  request.signal,
                );
                if (answer) {
                  usedModel = process.env["HF_MODEL"]?.trim() || "meta-llama/Llama-3.3-70B-Instruct";
                  started = true;
                  writer.write({ type: "text-start", id: textId });
                  writer.write({ type: "text-delta", id: textId, delta: answer });
                }
              } catch (error) {
                lastError = error;
                if (request.signal.aborted) throw error;
              }
            }
            // Keyless public text fallback keeps ordinary chat usable on local installs.
            if (!started && !request.signal.aborted && !hasImage) {
              try {
                const answer = await generatePollinationsFallback(
                  system,
                  modelMessages as unknown as { role: string; content: unknown }[],
                  request.signal,
                );
                if (answer) {
                  usedModel = "pollinations/openai";
                  started = true;
                  writer.write({ type: "text-start", id: textId });
                  writer.write({ type: "text-delta", id: textId, delta: answer });
                }
              } catch (error) {
                lastError = error;
                if (request.signal.aborted) throw error;
              }
            }
            // Last resort: built-in Lovable AI (no extra key needed).
            const lovableKey = process.env["LOVABLE_API_KEY"];
            if (!started && !request.signal.aborted && lovableKey) {
              try {
                usedModel = "google/gemini-3-flash-preview";
                const lovable = createLovableAiGatewayProvider(lovableKey);
                const result = streamText({
                  model: lovable(usedModel),
                  system,
                  messages: modelMessages,
                  abortSignal: request.signal,
                });
                for await (const part of result.fullStream) {
                  if (part.type === "error") throw part.error;
                  if (part.type !== "text-delta" || !part.text) continue;
                  if (!started) {
                    started = true;
                    writer.write({ type: "text-start", id: textId });
                  }
                  writer.write({ type: "text-delta", id: textId, delta: part.text });
                }
              } catch (error) {
                lastError = error;
                if (started) throw error;
              }
            }
            if (!started && lastError) {
              void supabase.from("api_usage").insert({
                user_id: user.id,
                feature: "chat",
                model: mode.model,
                success: false,
                error_message: String(lastError).slice(0, 500),
              });
              throw lastError;
            }

            if (!started) {
              writer.write({ type: "text-start", id: textId });
              writer.write({
                type: "text-delta",
                id: textId,
                delta: "Maaf, saya belum bisa menghasilkan jawaban untuk pesan itu. Coba tanyakan dengan cara lain.",
              });
            }
            writer.write({ type: "text-end", id: textId });

            void supabase
              .from("api_usage")
              .insert({ user_id: user.id, feature: "chat", model: usedModel, success: true });
          },
          onFinish: async ({ responseMessage }) => {
            if (!conversationId || !responseMessage) return;
            const content = textOf(responseMessage);
            if (!content) return;
            const { error } = await supabase.from("messages").insert({
              conversation_id: conversationId,
              user_id: user.id,
              role: "assistant",
              content,
              parts: responseMessage.parts as unknown as never,
              client_id: responseMessage.id,
            });
            if (error) console.error("Gagal menyimpan jawaban AI", error);
            await supabase
              .from("conversations")
              .update({ updated_at: new Date().toISOString() })
              .eq("id", conversationId);
          },
        });

        return createUIMessageStreamResponse({ stream });
      },
    },
  },
});