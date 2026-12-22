import { AppShell } from "@/components/app/app-shell";
import { ChatWindow } from "@/components/app/chat-window";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { UIMessage } from "ai";

type Search = { prompt?: string; mode?: string };

export const Route = createFileRoute("/chat/$threadId")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    ...(typeof search["prompt"] === "string" ? { prompt: search["prompt"] } : {}),
    ...(typeof search["mode"] === "string" ? { mode: search["mode"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Chat | Anjar AI" },
      { name: "description", content: "Percakapan AI dengan streaming, markdown, dan riwayat tersimpan." },
      { property: "og:title", content: "Chat | Anjar AI" },
      { property: "og:description", content: "Percakapan AI dengan riwayat tersimpan." },
    ],
  }),
  component: ChatPage,
});

function ChatPage() {
  const { threadId } = Route.useParams();
  const search = Route.useSearch();
  const { user } = useAuth();

  const thread = useQuery({
    queryKey: ["thread", threadId],
    // A brand-new chat (opened with a prompt) has no history to load first.
    enabled: !!user && !search.prompt,
    queryFn: async () => {
      const [{ data: conversation, error: convError }, { data: rows, error }] = await Promise.all([
        supabase.from("conversations").select("id,title,model").eq("id", threadId).maybeSingle(),
        supabase
          .from("messages")
          .select("id,role,content,parts,created_at")
          .eq("conversation_id", threadId)
          .order("created_at", { ascending: true }),
      ]);
      if (convError) throw convError;
      if (error) throw error;
      const messages: UIMessage[] = (rows ?? []).map((row) => ({
        id: row.id,
        role: row.role === "assistant" ? "assistant" : "user",
        parts: Array.isArray(row.parts)
          ? (row.parts as UIMessage["parts"])
          : [{ type: "text", text: row.content }],
      }));
      return { conversation, messages };
    },
  });

  return (
    <AppShell title={thread.data?.conversation?.title ?? "Chat"}>
      {thread.isLoading && !search.prompt ? (
        <div className="mx-auto w-full max-w-3xl space-y-4 p-6">
          <Skeleton className="h-16 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-16 w-1/2" />
        </div>
      ) : thread.isError ? (
        <div className="p-6 text-sm text-muted-foreground">Percakapan tidak dapat dimuat.</div>
      ) : (
        <ChatWindow
          key={threadId}
          threadId={threadId}
          initialMessages={thread.data?.messages ?? []}
          initialMode={search.mode ?? thread.data?.conversation?.model ?? "auto"}
          {...(search.prompt ? { initialPrompt: search.prompt } : {})}
        />
      )}
    </AppShell>
  );
}
