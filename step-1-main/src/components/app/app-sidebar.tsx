import { Logo } from "@/components/app/logo";
import { useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { createConversation, groupByDate, listConversations } from "@/lib/conversations";
import { cn, getAvatarUrl } from "@/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Archive,
  Home,
  LogOut,
  MessageSquare,
  MoreHorizontal,
  Moon,
  Pencil,
  Pin,
  PlusIcon,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

export function AppSidebar({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  const { user, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const conversations = useQuery({
    queryKey: ["conversations", showArchived],
    queryFn: () => listConversations(showArchived),
    enabled: !!user,
  });

  const filtered = useMemo(() => {
    const items = conversations.data ?? [];
    if (!search.trim()) return items;
    const q = search.toLowerCase();
    return items.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations.data, search]);

  const groups = useMemo(() => groupByDate(filtered), [filtered]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["conversations"] });

  const newChat = useMutation({
    mutationFn: async () => createConversation(user!.id),
    onSuccess: (id) => {
      void refresh();
      onNavigate?.();
      void navigate({ to: "/chat/$threadId", params: { threadId: id }, search: {} });
    },
    onError: () => toast.error("Gagal membuat chat baru."),
  });

  const update = async (id: string, patch: { title?: string; pinned?: boolean; archived?: boolean }) => {
    const { error } = await supabase.from("conversations").update(patch).eq("id", id);
    if (error) {
      toast.error("Gagal memperbarui chat.");
      return;
    }
    void refresh();
  };

  const clearAll = async () => {
    if (!user) return;
    if (!window.confirm("Hapus semua riwayat chat? Tindakan ini tidak bisa dibatalkan.")) return;
    const { error } = await supabase.from("conversations").delete().eq("user_id", user.id);
    if (error) {
      toast.error("Gagal menghapus riwayat.");
      return;
    }
    toast.success("Semua riwayat chat dihapus.");
    void refresh();
    void navigate({ to: "/" });
  };

  const remove = async (id: string) => {
    const { error } = await supabase.from("conversations").delete().eq("id", id);
    if (error) {
      toast.error("Gagal menghapus chat.");
      return;
    }
    toast.success("Chat dihapus.");
    void refresh();
    if (pathname.includes(id)) void navigate({ to: "/" });
  };

  return (
    <div className="flex h-full min-h-0 w-full max-w-full flex-col overflow-hidden bg-sidebar text-sidebar-foreground">
      <div className="flex items-center gap-2 px-3 py-3">
        <Logo className="size-8" src={getAvatarUrl(user)} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold font-display">Anjar AI</p>
          <p className="truncate text-[11px] text-muted-foreground">All-in-One Platform</p>
        </div>
      </div>

      <div className="px-3">
        <Button
          className="w-full justify-start gap-2"
          disabled={!user || newChat.isPending}
          onClick={() => newChat.mutate()}
        >
          <PlusIcon className="size-4" /> Chat baru
        </Button>
      </div>

      <div className="relative px-3 pt-3">
        <Search className="pointer-events-none absolute left-6 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari percakapan"
          className="pl-9"
        />
      </div>

      <nav className="mt-3 space-y-1 px-3">
        <SidebarLink to="/" icon={<Home className="size-4" />} label="Beranda" onNavigate={onNavigate} />
        <SidebarLink
          to="/settings"
          icon={<Settings className="size-4" />}
          label="Pengaturan & Memory"
          onNavigate={onNavigate}
        />
      </nav>

      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 text-[11px] uppercase tracking-wide text-muted-foreground">
        <span>Riwayat</span>
        <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          className="inline-flex items-center gap-1 hover:text-destructive"
          onClick={() => void clearAll()}
          aria-label="Hapus semua riwayat chat"
        >
          <Trash2 className="size-3" />
          Hapus
        </button>
        <button
          type="button"
          className="inline-flex items-center gap-1 hover:text-foreground"
          onClick={() => setShowArchived((v) => !v)}
        >
          <Archive className="size-3" />
          {showArchived ? "Semua" : "Aktif"}
        </button>
        </div>
      </div>

      <div className="scrollbar-thin mt-1 flex-1 space-y-4 overflow-y-auto px-2 pb-4">
        {conversations.isLoading ? (
          <div className="space-y-2 px-1">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">
            Belum ada percakapan.
          </p>
        ) : (
          groups.map((group) => (
            <div key={group.label}>
              <p className="px-2 pb-1 text-[11px] font-medium text-muted-foreground">{group.label}</p>
              <ul className="space-y-0.5">
                {group.items.map((c) => {
                  const active = pathname === `/chat/${c.id}`;
                  return (
                    <li
                      key={c.id}
                      className={cn(
                        "group flex items-center gap-1 rounded-md pr-1 transition-colors",
                        active ? "bg-sidebar-accent" : "hover:bg-sidebar-accent/60",
                      )}
                    >
                      <Link
                        to="/chat/$threadId"
                        params={{ threadId: c.id }}
                        search={{}}
                        onClick={onNavigate}
                        className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-sm"
                      >
                        {c.pinned ? (
                          <Pin className="size-3.5 shrink-0" />
                        ) : (
                          <MessageSquare className="size-3.5 shrink-0 text-muted-foreground" />
                        )}
                        <span className="truncate">{c.title}</span>
                      </Link>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" className="opacity-100 md:opacity-0 md:group-hover:opacity-100 data-[state=open]:opacity-100">
                            <MoreHorizontal className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          <DropdownMenuItem
                            onClick={() => {
                              const title = window.prompt("Nama baru", c.title);
                              if (title?.trim()) void update(c.id, { title: title.trim() });
                            }}
                          >
                            <Pencil className="mr-2 size-4" /> Ganti nama
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => void update(c.id, { pinned: !c.pinned })}>
                            <Pin className="mr-2 size-4" /> {c.pinned ? "Lepas sematan" : "Sematkan"}
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => void update(c.id, { archived: !c.archived })}>
                            <Archive className="mr-2 size-4" /> {c.archived ? "Kembalikan" : "Arsipkan"}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => void remove(c.id)}>
                            <Trash2 className="mr-2 size-4" /> Hapus
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>

      <div className="border-t border-sidebar-border p-2">
        <div className="flex items-center gap-2">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background">
            {(user?.email ?? "?").slice(0, 1).toUpperCase()}
          </div>
          <p className="min-w-0 flex-1 truncate text-xs">{user?.email ?? "Tamu"}</p>
          <Button variant="ghost" size="icon-sm" onClick={toggleTheme} aria-label="Ganti tema">
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Keluar"
            onClick={async () => {
              await signOut();
              void navigate({ to: "/auth" });
            }}
          >
            <LogOut className="size-4" />
          </Button>
        </div>
      </div>
      {onNavigate ? (
        <button
          type="button"
          onClick={onNavigate}
          className="absolute right-2 top-2 rounded-md p-1 md:hidden"
          aria-label="Tutup menu"
        >
          <X className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

function SidebarLink({
  to,
  icon,
  label,
  onNavigate,
}: {
  to: string;
  icon: React.ReactNode;
  label: string;
  onNavigate?: (() => void) | undefined;
}) {
  return (
    <Link
      to={to as "/"}
      onClick={onNavigate}
      activeOptions={{ exact: true }}
      className="flex items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-sidebar-accent/60 [&.active]:bg-sidebar-accent"
    >
      {icon}
      {label}
    </Link>
  );
}