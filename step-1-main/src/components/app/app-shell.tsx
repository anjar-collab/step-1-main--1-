import { AppSidebar } from "@/components/app/app-sidebar";
import { Logo } from "@/components/app/logo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/lib/auth";
import { getAvatarUrl } from "@/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, LogOut, Menu, UserRound } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

export function AppShell({
  title,
  back,
  children,
}: {
  title?: string;
  back?: boolean;
  children: ReactNode;
}) {
  const { user, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const displayName =
    (meta["full_name"] as string | undefined) ??
    (meta["name"] as string | undefined) ??
    user?.email?.split("@")[0] ??
    "Tamu";
  const avatar = getAvatarUrl(user);

  useEffect(() => {
    if (!loading && !user) void navigate({ to: "/auth" });
  }, [user, loading, navigate]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background">
        <div className="logo3d-scene">
          <span className="logo3d-glow" aria-hidden />
          <span className="logo3d-ring" aria-hidden />
          <span className="logo3d-ring logo3d-ring-2" aria-hidden />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} className="logo3d-spark" style={{ ["--i" as string]: i }} aria-hidden />
          ))}
          <div className="logo3d-cube">
            <Logo className="size-24" />
          </div>
          <span className="logo3d-shadow" aria-hidden />
        </div>
        <span className="logo3d-bar" aria-hidden />
      </div>
    );
  }

  return (
    <div className="flex h-dvh min-h-0 w-full max-w-full overflow-hidden bg-background">
      <aside className="hidden w-72 shrink-0 border-r border-sidebar-border md:block">
        <AppSidebar />
      </aside>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-[85vw] max-w-xs p-0">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <AppSidebar onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="grid h-14 shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b border-border px-3 md:px-5">
          <div className="flex shrink-0 items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              className="md:hidden"
              aria-label="Buka menu"
              onClick={() => setOpen(true)}
            >
              <Menu className="size-5" />
            </Button>
            {back ? (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Kembali"
                onClick={() => {
                  if (window.history.length > 1) window.history.back();
                  else void navigate({ to: "/" });
                }}
              >
                <ArrowLeft className="size-5" />
              </Button>
            ) : null}
          </div>
           <h1 className="min-w-0 truncate text-sm font-medium">{title ?? "Anjar AI"}</h1>
           <div className="shrink-0">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Akun saya"
                  className="rounded-full ring-offset-background transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  {avatar ? (
                    <img
                      src={avatar}
                      alt={`Foto profil ${displayName}`}
                      className="size-8 rounded-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="flex size-8 items-center justify-center rounded-full bg-muted">
                      <UserRound className="size-4 text-muted-foreground" />
                    </span>
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="truncate">
                  <span className="block truncate">{displayName}</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground">
                    {user.email ?? "Akun tamu"}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void navigate({ to: "/account" })}>
                  <UserRound className="size-4" /> Akun saya
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    void (async () => {
                      await signOut();
                      void navigate({ to: "/auth" });
                    })();
                  }}
                >
                  <LogOut className="size-4" /> Keluar & ganti akun
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

         <main className="min-h-0 min-w-0 flex-1 overflow-hidden">{children}</main>
      </div>
    </div>
  );
}
