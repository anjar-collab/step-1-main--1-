import { AppShell } from "@/components/app/app-shell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { getAvatarUrl } from "@/lib/utils";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LogOut, Settings as SettingsIcon, UserRound } from "lucide-react";

export const Route = createFileRoute("/account")({
  component: AccountPage,
  head: () => ({
    meta: [
      { title: "Akun — Anjar AI" },
      {
        name: "description",
        content: "Kelola akun Anjar AI Anda: profil Google, keluar, dan ganti akun.",
      },
      { property: "og:title", content: "Akun — Anjar AI" },
      {
        property: "og:description",
        content: "Kelola akun Anjar AI Anda: profil Google, keluar, dan ganti akun.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function AccountPage() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const name =
    (meta["full_name"] as string | undefined) ??
    (meta["name"] as string | undefined) ??
    user?.email?.split("@")[0] ??
    "Tamu";
  const avatar = getAvatarUrl(user);
  const provider = (user?.app_metadata?.provider as string | undefined) ?? "email";

  return (
    <AppShell title="Akun" back>
      <div className="scrollbar-thin mx-auto h-full w-full min-w-0 max-w-lg space-y-6 overflow-x-hidden overflow-y-auto p-4 md:p-8">
        <div className="soft-pop grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-4 rounded-2xl border border-border p-4">
          {avatar ? (
            <img
              src={avatar}
              alt={`Foto profil ${name}`}
              className="size-16 shrink-0 rounded-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-muted">
              <UserRound className="size-7 text-muted-foreground" />
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-base font-medium">{name}</p>
            <p className="truncate text-sm text-muted-foreground">
              {user?.email ?? "Akun tamu"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Masuk lewat {provider}</p>
          </div>
        </div>

        <div className="space-y-2">
          <Button
            variant="outline"
            className="w-full justify-start"
            onClick={() => void navigate({ to: "/settings" })}
          >
            <SettingsIcon className="size-4" /> Pengaturan
          </Button>
          <Button
            variant="destructive"
            className="w-full justify-start"
            onClick={async () => {
              await signOut();
              void navigate({ to: "/auth" });
            }}
          >
            <LogOut className="size-4" /> Keluar & ganti akun
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
