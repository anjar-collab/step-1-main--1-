import { Link } from "@tanstack/react-router";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageAction,
  MessageActions,
  MessageContent,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
  usePromptInputAttachments,
  type PromptInputMessage,
} from "@/components/ai-elements/prompt-input";
import { AttachmentChips } from "@/components/app/attachment-chips";
import { MarkdownMessage } from "@/components/app/markdown-message";
import { Logo } from "@/components/app/logo";
import { VoiceChat } from "@/components/app/voice-chat";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { getAvatarUrl } from "@/lib/utils";
import { MODEL_MODES } from "@/lib/models";
import type { User } from "@supabase/supabase-js";
import { useRecorder } from "@/lib/use-recorder";
import { cn } from "@/lib/utils";
import { randomQuote } from "@/lib/quotes";
import { removeCodeIncremental, splitSpeechChunks } from "@/lib/voice";
import { useVoice } from "@/lib/voice-settings";
import { useChat } from "@ai-sdk/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DefaultChatTransport, type UIMessage } from "ai";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AudioLines,
  Camera,
  Copy,
  Download,
  FileText,
  FileUp,
  ImageIcon,
  Mic,
  Pause,
  Plus,
  RefreshCcw,
  Share2,
  Square,
  ThumbsDown,
  ThumbsUp,
  Volume2,
} from "lucide-react";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

const ACCEPT =
  "image/png,image/jpeg,image/jpg,image/webp,image/gif,application/pdf," +
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document," +
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet," +
  "application/msword,application/vnd.ms-excel,text/plain,text/csv,text/markdown,application/json";
const MAX_FILE_SIZE = 20 * 1024 * 1024;

function textOf(message: UIMessage) {
  return (message.parts ?? [])
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("");
}

function timeGreeting() {
  const hour = new Date().getHours();
  if (hour < 11) return "Selamat pagi";
  if (hour < 15) return "Selamat siang";
  if (hour < 19) return "Selamat sore";
  return "Selamat malam";
}

function displayName(user: User | null): string {
  if (!user) return "";
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  const name =
    typeof meta?.["full_name"] === "string" && meta["full_name"].trim()
      ? meta["full_name"].trim()
      : typeof meta?.["name"] === "string" && meta["name"].trim()
        ? meta["name"].trim()
        : "";
  if (name) return name.split(" ")[0] ?? "";
  return user.email?.split("@")[0] ?? "";
}

/** Never show raw JSON / stack text to the user. */
function friendlyMessage(raw: string | undefined): string {
  const fallback = "AI gagal menjawab saat ini. Silakan coba lagi.";
  if (!raw) return fallback;
  let text = raw.trim();
  if (text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as { error?: string; message?: string };
      text = parsed.error ?? parsed.message ?? "";
    } catch {
      text = "";
    }
  }
  if (!text || text.length > 240 || /^[A-Za-z ]*Error\b/.test(text)) return fallback;
  return text;
}

type FilePart = { type: "file"; url: string; filename?: string; mediaType?: string };
type ChatImageOptions = {
  aspect: "square" | "landscape" | "portrait";
  style: "natural" | "cinematic" | "illustration";
};

function filesOf(message: UIMessage) {
  return (message.parts ?? []).filter((part): part is never => part.type === "file") as unknown as FilePart[];
}

/** Attachment + microphone controls; must live inside <PromptInput>. */
function InputExtras({
  disabled,
  onTranscript,
  onRecordingChange,
}: {
  disabled: boolean;
  onTranscript: (text: string) => void;
  onRecordingChange: (recording: boolean) => void;
}) {
  const attachments = usePromptInputAttachments();
  const recorder = useRecorder();
  const photoRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);


  useEffect(() => {
    onRecordingChange(recorder.recording);
  }, [recorder.recording, onRecordingChange]);

  const toggleMic = async () => {
    if (recorder.recording) {
      try {
        const text = await recorder.stopAndTranscribe();
        if (!text) toast.error("Tidak ada suara yang terdeteksi.");
        else onTranscript(text);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Transkripsi gagal.");
      }
      return;
    }
    try {
      await recorder.start();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Mikrofon tidak tersedia.");
    }
  };

  return (
    <>
      <input
        ref={photoRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) attachments.add(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          if (e.target.files?.length) attachments.add(e.target.files);
          e.target.value = "";
        }}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Tambah lampiran"
            disabled={disabled || recorder.recording}
          >
            <Plus className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-52">
          <DropdownMenuItem onSelect={() => attachments.openFileDialog()}>
            <FileUp className="size-4" /> Upload File
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => photoRef.current?.click()}>
            <ImageIcon className="size-4" /> Upload Foto
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => cameraRef.current?.click()}>
            <Camera className="size-4" /> Ambil Gambar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        type="button"
        variant={recorder.recording ? "default" : "ghost"}
        size="icon-sm"
        aria-label={recorder.recording ? "Hentikan rekaman" : "Rekam suara"}
        disabled={disabled || recorder.transcribing}
        onClick={() => void toggleMic()}
      >
        {recorder.transcribing ? (
          <AudioLines className="size-4 animate-pulse" />
        ) : recorder.recording ? (
          <Square className="size-4" />
        ) : (
          <Mic className="size-4" />
        )}
      </Button>
      {recorder.recording ? (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="size-2 animate-pulse rounded-full bg-destructive" />
          Mendengarkan…
          <span
            className="h-3 rounded-full bg-foreground/70 transition-all"
            style={{ width: `${8 + recorder.level * 40}px` }}
          />
        </span>
      ) : null}
      {recorder.transcribing ? (
        <span className="text-xs text-muted-foreground">Mentranskripsi…</span>
      ) : null}
    </>
  );
}

/** Submit stays enabled when only attachments (e.g. a photo) are queued. */
function SubmitControl({
  hasText,
  busy,
  status,
  disabled,
  onStop,
}: {
  hasText: boolean;
  busy: boolean;
  status: "submitted" | "streaming" | "ready" | "error";
  disabled: boolean;
  onStop: () => void;
}) {
  const attachments = usePromptInputAttachments();
  const canSend = hasText || attachments.files.length > 0;
  return (
    <PromptInputSubmit
      status={status}
      disabled={(!canSend && !busy) || disabled}
      onClick={busy ? onStop : undefined}
    />
  );
}

/** Minimal "thinking" animation: three smooth pulsing dots. */
const IMAGE_INTENT =
  /\b(buat(kan)?|bikin(kan)?|gambarkan|generate|create|draw|lukis(kan)?)\b[^.?!]{0,40}\b(gambar|foto|ilustrasi|logo|poster|wallpaper|image|picture|lukisan)\b/i;

function ImageGeneratingIndicator() {
  return (
    <div className="soft-pop flex w-full max-w-[min(100%,20rem)] flex-col gap-2" role="status" aria-label="Membuat gambar">
      <div className="image-gen-box relative aspect-square overflow-hidden rounded-2xl border border-border bg-muted">
        <div className="image-gen-shimmer absolute inset-0" />
        <div className="absolute inset-0 grid place-items-center">
          <div className="image-gen-orb size-16 rounded-full" />
        </div>
      </div>
      <span className="text-xs text-muted-foreground">Membuat gambar…</span>
    </div>
  );
}

function ThinkingIndicator() {
  return (
    <div className="soft-pop flex items-center px-1 py-4" aria-label="AI sedang memproses">
      <span className="flex items-center gap-1.5">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="size-2 rounded-full bg-foreground/70 animate-[thinking-dot_1.2s_ease-in-out_infinite]"
            style={{ animationDelay: `${i * 180}ms` }}
          />
        ))}
      </span>
    </div>
  );
}


export function ChatWindow({
  threadId,
  initialMessages,
  initialMode,
  initialPrompt,
}: {
  threadId: string;
  initialMessages: UIMessage[];
  initialMode: string;
  initialPrompt?: string;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { settings, speech, speechState, speakingId } = useVoice();
  const [mode, setMode] = useState(initialMode);
  const [imageOptions, setImageOptions] = useState<ChatImageOptions>({
    aspect: "square",
    style: "natural",
  });
  const [input, setInput] = useState("");
  const [voiceMode, setVoiceMode] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [recordingInInput, setRecordingInInput] = useState(false);
  const [feedback, setFeedback] = useState<Record<string, 1 | -1>>({});
  const [quote, setQuote] = useState<string | null>(null);

  useEffect(() => {
    setQuote(randomQuote());
  }, []);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const sentInitial = useRef(false);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const imageOptionsRef = useRef(imageOptions);
  imageOptionsRef.current = imageOptions;
  const speechCursor = useRef<{
    id: string;
    consumed: number;
    buffer: string;
    seq: number;
    code: { inCode: boolean };
  } | null>(
    null,
  );

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        headers: async () => {
          const { data } = await supabase.auth.getSession();
          return data.session?.access_token
            ? { Authorization: `Bearer ${data.session.access_token}` }
            : {};
        },
        body: () => ({ conversationId: threadId, mode: modeRef.current, imageOptions: imageOptionsRef.current }),
      }),
    [threadId],
  );

  const { messages, sendMessage, status, stop, regenerate, error } = useChat({
    id: threadId,
    messages: initialMessages,
    transport,
    onError: (err) => toast.error(friendlyMessage(err.message)),
  });

  const busy = status === "submitted" || status === "streaming";
  const autoSpeak = (settings.autoPlay || voiceMode) && speakerOn;

  const lastMessage = messages.at(-1);

  // Streaming TTS: speak sentence-sized chunks while the model is still typing.
  useEffect(() => {
    if (!autoSpeak) return;
    if (!lastMessage || lastMessage.role !== "assistant") return;

    const id = lastMessage.id;
    const full = textOf(lastMessage);
    let cursor = speechCursor.current;
    if (!cursor || cursor.id !== id) {
      cursor = { id, consumed: 0, buffer: "", seq: 0, code: { inCode: false } };
      speechCursor.current = cursor;
      speech.begin(id);
    }
    if (speech.messageId !== id) return;

    if (full.length > cursor.consumed) {
      cursor.buffer += removeCodeIncremental(full.slice(cursor.consumed), cursor.code);
      cursor.consumed = full.length;
      const { chunks, rest } = splitSpeechChunks(cursor.buffer);
      cursor.buffer = rest;
      for (const chunk of chunks) {
        speech.push(id, `${cursor.seq++}`, chunk);
      }
    }

    if (!busy) {
      if (cursor.buffer.trim()) {
        speech.push(id, `${cursor.seq++}`, cursor.buffer);
        cursor.buffer = "";
      }
      speech.end(id);
    }
  }, [autoSpeak, lastMessage, busy, speech]);

  useEffect(() => {
    textareaRef.current?.focus();
  }, [threadId]);

  useEffect(() => {
    if (!busy) textareaRef.current?.focus();
  }, [busy]);

  const maybeRenameThread = async (first: string) => {
    const title = first.slice(0, 60);
    await supabase.from("conversations").update({ title }).eq("id", threadId);
    void queryClient.invalidateQueries({ queryKey: ["conversations"] });
  };

  const submit = async (text: string) => {
    return submitMessage({ text, files: [] });
  };

  const submitMessage = async (message: PromptInputMessage) => {
    const text = message.text ?? "";
    const files = message.files ?? [];
    const value = text.trim();
    if ((!value && files.length === 0) || !user) return;

    // Interrupt: kill any audio/generation still running before the new turn.
    speech.stop();
    speechCursor.current = null;
    if (busy) stop();

    if (messages.length === 0) void maybeRenameThread(value);
    setInput("");
    await sendMessage({ text: value, files });
  };

  useEffect(() => {
    if (sentInitial.current) return;
    if (!initialPrompt || !user || initialMessages.length > 0) return;
    sentInitial.current = true;
    void submit(initialPrompt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt, user]);

  const handleSubmit = (message: PromptInputMessage) => {
    void submitMessage({ text: message.text || input, files: message.files ?? [] });
  };

  const speakMessage = (message: UIMessage) => {
    const text = textOf(message);
    if (!text.trim()) return;
    speech.begin(message.id);
    let seq = 0;
    let rest = text;
    for (;;) {
      const split = splitSpeechChunks(rest, { minChars: 60, maxChars: 320 });
      for (const chunk of split.chunks) speech.push(message.id, `${seq++}`, chunk);
      if (split.chunks.length === 0) break;
      rest = split.rest;
    }
    if (rest.trim()) speech.push(message.id, `${seq++}`, rest);
    speech.end(message.id);
  };

  const rate = async (message: UIMessage, rating: 1 | -1) => {
    setFeedback((prev) => ({ ...prev, [message.id]: rating }));
    if (!user) return;
    const { error } = await supabase.from("message_feedback").upsert(
      {
        user_id: user.id,
        conversation_id: threadId,
        message_client_id: message.id,
        rating,
      },
      { onConflict: "user_id,message_client_id" },
    );
    if (error) toast.error("Gagal menyimpan umpan balik.");
    else toast.success("Terima kasih atas umpan baliknya.");
  };

  const share = async (text: string) => {
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch {
        return;
      }
    }
    await navigator.clipboard.writeText(text);
    toast.success("Jawaban disalin untuk dibagikan.");
  };

  return (
    <div className="flex h-full min-h-0 min-w-0 max-w-full flex-col overflow-hidden">
      <Conversation className="min-h-0 min-w-0 flex-1">
        <ConversationContent className="mx-auto w-full min-w-0 max-w-3xl overflow-x-hidden px-3 py-5 sm:px-4 sm:py-6">
          {messages.length === 0 ? (
            <ConversationEmptyState className="min-h-[50vh] min-w-0 gap-4 px-3 sm:px-8">
              <div className="reveal reveal-1">
                <Logo className="glow-ring size-12" src={getAvatarUrl(user)} />
              </div>
              <h2 className="reveal reveal-2 max-w-full break-words text-2xl font-semibold sm:text-3xl">
                {`${timeGreeting()}, ${displayName(user)}`}
              </h2>
              <p className="reveal reveal-3 text-sm text-muted-foreground">
                Ada yang bisa saya bantu?
              </p>
              <p className="reveal reveal-4 mx-auto max-w-md text-balance text-sm italic text-muted-foreground/80">
                {quote ? `“${quote}”` : "\u00a0"}
              </p>
            </ConversationEmptyState>
          ) : (
            messages.map((message) => {
              const content = textOf(message);
              const files = filesOf(message);
              const isSpeaking = speakingId === message.id && speechState !== "idle";
              const isTyping =
                message.role === "assistant" && status === "streaming" && message.id === lastMessage?.id;
              return (
                <Message key={message.id} from={message.role}>
                  {files.length > 0 ? (
                    <div
                      className={cn(
                        "grid max-w-[min(100%,20rem)] gap-1.5",
                        files.length === 1 ? "grid-cols-1" : "grid-cols-2",
                        message.role === "user" && "ml-auto",
                      )}
                    >
                      {files.map((file, index) =>
                        file.mediaType?.startsWith("image/") ? (
                          <div key={`${message.id}-${index}`} className="group relative">
                            <a
                              href={file.url}
                              target="_blank"
                              rel="noreferrer"
                              className="soft-pop block aspect-square overflow-hidden rounded-2xl border border-border bg-muted"
                            >
                              <img
                                src={file.url}
                                alt={file.filename ?? "Foto"}
                                className="size-full object-cover"
                              />
                            </a>
                            {message.role === "assistant" ? (
                              <Button
                                asChild
                                type="button"
                                variant="secondary"
                                size="icon-sm"
                                className="absolute right-2 top-2 shadow-sm"
                                aria-label={`Unduh ${file.filename ?? "gambar"}`}
                              >
                                <a href={file.url} download={file.filename ?? "anjar-ai-gambar"}>
                                  <Download className="size-4" />
                                </a>
                              </Button>
                            ) : null}
                          </div>
                        ) : (
                          <span
                            key={`${message.id}-${index}`}
                            className="col-span-full flex min-w-0 max-w-full items-center gap-2 overflow-hidden rounded-xl border border-border bg-card px-3 py-2 text-xs [overflow-wrap:anywhere]"
                          >
                            <FileText className="size-3.5 shrink-0" />
                            {file.filename ?? "Lampiran"}
                          </span>
                        ),
                      )}
                    </div>
                  ) : null}
                  {content || message.role === "assistant" ? (
                  <MessageContent>
                    <MarkdownMessage>{content}</MarkdownMessage>
                    {isTyping ? (
                      <span
                        aria-hidden
                        className="ml-0.5 inline-block h-4 w-[2px] translate-y-[3px] animate-pulse rounded-sm bg-foreground/70"
                      />
                    ) : null}
                  </MessageContent>
                  ) : null}
                  {message.role === "assistant" && !busy ? (
                    <MessageActions className="scrollbar-thin w-full flex-nowrap pb-1 sm:flex-wrap">
                      <MessageAction
                        tooltip={
                          isSpeaking && speechState !== "paused" ? "Jeda suara" : "Dengarkan"
                        }
                        onClick={() => {
                          if (isSpeaking && speechState === "paused") speech.resume();
                          else if (isSpeaking) speech.pause();
                          else speakMessage(message);
                        }}
                      >
                        {isSpeaking && speechState !== "paused" ? (
                          <Pause className="size-4" />
                        ) : (
                          <Volume2 className="size-4" />
                        )}
                      </MessageAction>
                      {isSpeaking ? (
                        <MessageAction tooltip="Hentikan suara" onClick={() => speech.stop()}>
                          <Square className="size-4" />
                        </MessageAction>
                      ) : null}
                      <MessageAction
                        tooltip="Salin"
                        onClick={() => {
                          void navigator.clipboard.writeText(content);
                          toast.success("Disalin.");
                        }}
                      >
                        <Copy className="size-4" />
                      </MessageAction>
                      <MessageAction tooltip="Bagikan" onClick={() => void share(content)}>
                        <Share2 className="size-4" />
                      </MessageAction>
                      <MessageAction tooltip="Jawaban bagus" onClick={() => void rate(message, 1)}>
                        <ThumbsUp
                          className={cn("size-4", feedback[message.id] === 1 && "fill-current")}
                        />
                      </MessageAction>
                      <MessageAction tooltip="Jawaban kurang" onClick={() => void rate(message, -1)}>
                        <ThumbsDown
                          className={cn("size-4", feedback[message.id] === -1 && "fill-current")}
                        />
                      </MessageAction>
                      <MessageAction tooltip="Buat ulang" onClick={() => void regenerate()}>
                        <RefreshCcw className="size-4" />
                      </MessageAction>
                    </MessageActions>
                  ) : null}


                </Message>
              );
            })
          )}

          {status === "submitted" ? (
            lastMessage?.role === "user" && IMAGE_INTENT.test(textOf(lastMessage)) ? (
              <ImageGeneratingIndicator />
            ) : (
              <ThinkingIndicator />
            )
          ) : null}


          {speechState !== "idle" && !busy ? (
            <div className="px-1 py-2 text-xs text-muted-foreground">
              {speechState === "paused" ? "Suara dijeda." : "Memutar suara…"}
            </div>
          ) : null}

          {error ? (
            <div className="message-in mt-4 max-w-full overflow-hidden rounded-lg border border-border bg-card p-4 text-sm">
              <p className="font-medium">Jawaban gagal dikirim</p>
              <p className="mt-1 text-muted-foreground">{friendlyMessage(error.message)}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void regenerate()}
                disabled={busy}
                className="mt-3"
              >
                Coba lagi
              </Button>
            </div>
          ) : null}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="shrink-0 border-t border-border bg-background/80 px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:px-4">
        <div className="mx-auto w-full max-w-3xl">
          <GuestQuota user={user} messageCount={messages.length} />
          <PromptInput
            onSubmit={handleSubmit}
            accept={ACCEPT}
            multiple
            maxFiles={5}
            maxFileSize={MAX_FILE_SIZE}
            onError={(err) =>
              toast.error(
                err.code === "max_file_size"
                  ? "File terlalu besar (maksimal 20 MB)."
                  : err.code === "max_files"
                    ? "Maksimal 5 file per pesan."
                    : "Tipe file ini belum didukung.",
              )
            }
          >
            <AttachmentChips />
            <PromptInputTextarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Message AI..."
              rows={1}
              className="min-h-[44px] max-h-40 py-3"
            />

            <PromptInputFooter className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-1">
              <PromptInputTools className="min-w-0 flex-wrap gap-1 overflow-hidden">
                <InputExtras
                  disabled={busy}
                  onTranscript={(text) =>
                    setInput((prev) => (prev ? `${prev} ${text}` : text))
                  }
                  onRecordingChange={setRecordingInInput}
                />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="Pilihan gambar">
                      <ImageIcon className="size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-56">
                    <DropdownMenuLabel>Rasio gambar</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={imageOptions.aspect}
                      onValueChange={(value) =>
                        setImageOptions((current) => ({
                          ...current,
                          aspect: value as ChatImageOptions["aspect"],
                        }))
                      }
                    >
                      <DropdownMenuRadioItem value="square">Kotak · 1:1</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="landscape">Lanskap · 16:9</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="portrait">Potret · 9:16</DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Gaya gambar</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={imageOptions.style}
                      onValueChange={(value) =>
                        setImageOptions((current) => ({
                          ...current,
                          style: value as ChatImageOptions["style"],
                        }))
                      }
                    >
                      <DropdownMenuRadioItem value="natural">Natural</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="cinematic">Sinematik</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="illustration">Ilustrasi</DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Select value={mode} onValueChange={setMode}>
                  <SelectTrigger className="h-8 w-[112px] max-w-full text-xs sm:w-[136px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MODEL_MODES.map((m) => (
                      <SelectItem key={m.id} value={m.id} className="text-xs">
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Mode percakapan suara"
                  onClick={() => {
                    setVoiceMode(true);
                    setSpeakerOn(true);
                  }}
                >
                  <AudioLines className="size-4" />
                </Button>
              </PromptInputTools>
              <SubmitControl
                hasText={Boolean(input.trim())}
                busy={busy}
                status={status}
                disabled={recordingInInput}
                onStop={() => void stop()}
              />

            </PromptInputFooter>
          </PromptInput>
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            Anjar AI dapat membuat kesalahan. Periksa informasi penting.
          </p>
        </div>
      </div>

      <VoiceChat
        open={voiceMode}
        busy={busy}
        speechState={speechState}
        muted={micMuted}
        speakerOn={speakerOn}
        onMutedChange={setMicMuted}
        onSpeakerChange={(on) => {
          setSpeakerOn(on);
          if (!on) speech.stop();
        }}
        onSend={(text) => void submit(text)}
        onClose={() => {
          setVoiceMode(false);
          speech.stop();
        }}
      />
    </div>
  );
}

const GUEST_LIMIT = 5;

/** Shows how many free questions a guest (anonymous) account has left. */
function GuestQuota({ user, messageCount }: { user: User | null; messageCount: number }) {
  const isGuest = Boolean(user && (user as unknown as { is_anonymous?: boolean }).is_anonymous);
  const { data: used = 0 } = useQuery({
    queryKey: ["guest-usage", user?.id, messageCount],
    enabled: isGuest,
    queryFn: async () => {
      const { count } = await supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user!.id)
        .eq("role", "user");
      return count ?? 0;
    },
  });

  if (!isGuest) return null;
  const left = Math.max(0, GUEST_LIMIT - used);

  return (
    <div className="mb-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      {left > 0 ? (
        <span>
          Mode tamu: sisa <span className="font-medium text-foreground">{left}</span> dari {GUEST_LIMIT} pertanyaan.{" "}
          <Link to="/auth" className="underline underline-offset-2">
            Masuk
          </Link>{" "}
          untuk akses penuh.
        </span>
      ) : (
        <span>
          Batas {GUEST_LIMIT} pertanyaan mode tamu sudah habis.{" "}
          <Link to="/auth" className="underline underline-offset-2">
            Masuk atau daftar
          </Link>{" "}
          untuk melanjutkan.
        </span>
      )}
    </div>
  );
}
