import { AppShell } from "@/components/app/app-shell";
import { Logo } from "@/components/app/logo";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { createConversation, listConversations } from "@/lib/conversations";
import { getAvatarUrl } from "@/lib/utils";
import { randomQuote } from "@/lib/quotes";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowUp, Code2, FileText, Languages, Lightbulb, PenLine, Sparkle, Table2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Anjar AI — Chat, Analisis & Koding" },
      {
        name: "description",
        content:
          "Platform Anjar AI all-in-one: chat streaming, penulisan, analisis dokumen, dan bantuan koding dalam satu tempat.",
      },
      { property: "og:title", content: "Anjar AI — Chat, Analisis & Koding" },
      {
        property: "og:description",
        content: "Chat AI streaming, penulisan, analisis, dan koding dalam satu platform.",
      },
    ],
  }),
  component: Home,
});

const QUICK_ACTIONS = [
  { icon: PenLine, label: "Tulis artikel", prompt: "Bantu saya menulis artikel tentang ", mode: "auto" },
  { icon: Code2, label: "Bantu koding", prompt: "Tulis kode untuk ", mode: "coding" },
  { icon: Lightbulb, label: "Jelaskan konsep", prompt: "Jelaskan dengan sederhana konsep ", mode: "reasoning" },
  { icon: Table2, label: "Analisis data", prompt: "Analisis data berikut dan buat ringkasan: ", mode: "reasoning" },
  { icon: Languages, label: "Terjemahkan", prompt: "Terjemahkan teks berikut ke Bahasa Inggris: ", mode: "fast" },
  { icon: FileText, label: "Ringkas teks", prompt: "Ringkas teks berikut menjadi 10 poin: ", mode: "fast" },
];

function Home() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [prompt, setPrompt] = useState("");
  const [quote, setQuote] = useState<string | null>(null);

  useEffect(() => {
    setQuote(randomQuote());
  }, []);

  const recent = useQuery({
    queryKey: ["conversations", false],
    queryFn: () => listConversations(false),
    enabled: !!user,
  });

  // Open the chat instantly; the conversation row is created in the background.
  const start = useMutation({
    mutationFn: async ({ id, text, mode }: { id: string; text: string; mode: string }) => {
      await createConversation(user!.id, mode, text.slice(0, 60), id);
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["conversations"] }),
    onError: () => toast.error("Gagal menyimpan percakapan."),
  });

  const submit = (text: string, mode = "auto") => {
    const value = text.trim();
    if (!value) return;
    const id = crypto.randomUUID();
    start.mutate({ id, text: value, mode });
    void navigate({ to: "/chat/$threadId", params: { threadId: id }, search: { prompt: value, mode } });
  };

  return (
    <AppShell title="Beranda">
      <div className="scrollbar-thin h-full min-w-0 overflow-x-hidden overflow-y-auto">
        <div className="grid-noise border-b border-border">
          <div className="mx-auto w-full min-w-0 max-w-3xl px-4 py-10 text-center sm:py-14">
            <div className="reveal reveal-1">
              <Logo className="glow-ring mx-auto size-12" src={getAvatarUrl(user)} />
            </div>
            <h2 className="reveal reveal-2 mt-5 break-words text-3xl font-semibold sm:text-4xl">
              Ada yang bisa dibantu?
            </h2>
            <p className="reveal reveal-3 mt-2 text-sm text-muted-foreground">
              Tulis apa saja — Anjar AI akan memilih pendekatan terbaik.
            </p>
            <p className="reveal reveal-4 mx-auto mt-4 max-w-md text-balance text-sm italic text-muted-foreground/80">
              {quote ? `“${quote}”` : "\u00a0"}
            </p>


            <div className="glass reveal reveal-5 mt-8 min-w-0 overflow-hidden rounded-2xl border border-border p-2 text-left">
              <Textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submit(prompt);
                  }
                }}
                placeholder="Message AI..."
                className="min-h-24 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0"
              />
              <div className="flex justify-end p-1">
                <Button
                  size="icon-sm"
                  disabled={!prompt.trim() || start.isPending}
                  onClick={() => submit(prompt)}
                  aria-label="Kirim"
                >
                  <ArrowUp className="size-4" />
                </Button>
              </div>
            </div>

            <div className="reveal reveal-6 mt-6 flex flex-wrap justify-center gap-2">
              {QUICK_ACTIONS.map((action) => (
                <Button
                  key={action.label}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPrompt(action.prompt)}
                  className="rounded-full text-xs"
                >
                  <action.icon className="size-3.5" />
                  {action.label}
                </Button>
              ))}
            </div>
          </div>
        </div>

        <section className="mx-auto w-full max-w-3xl px-4 py-10">
          <h3 className="flex items-center gap-2 text-sm font-medium">
            <Sparkle className="size-4" /> Percakapan terbaru
          </h3>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {recent.isLoading ? (
              [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full" />)
            ) : (recent.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Belum ada percakapan.</p>
            ) : (
              (recent.data ?? []).slice(0, 6).map((c) => (
                <Button
                  key={c.id}
                  type="button"
                  variant="outline"
                  onClick={() =>
                    void navigate({ to: "/chat/$threadId", params: { threadId: c.id }, search: {} })
                  }
                  className="h-auto min-w-0 justify-start overflow-hidden rounded-xl bg-card p-4 text-left"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{c.title}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {new Date(c.updated_at).toLocaleString("id-ID")}
                    </span>
                  </span>
                </Button>
              ))
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
