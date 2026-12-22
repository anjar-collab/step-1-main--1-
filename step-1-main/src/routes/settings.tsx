import { AppShell } from "@/components/app/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { VOICES, loadDeviceVoices } from "@/lib/voice";
import { useTheme } from "@/components/theme-provider";
import { useVoice } from "@/lib/voice-settings";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Moon, Sun, Trash2, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Pengaturan & Memory | Anjar AI" },
      {
        name: "description",
        content: "Atur profil, tema, dan memory yang boleh diingat oleh Anjar AI.",
      },
      { property: "og:title", content: "Pengaturan & Memory | Anjar AI" },
      { property: "og:description", content: "Kelola profil dan memory Anjar AI Anda." },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { settings: voice, update: updateVoice, speech } = useVoice();
  const { theme, toggleTheme } = useTheme();
  const [deviceVoices, setDeviceVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    void loadDeviceVoices().then(setDeviceVoices);
  }, []);

  const [displayName, setDisplayName] = useState("");
  const [newMemory, setNewMemory] = useState("");

  const profile = useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id,display_name,memory_enabled")
        .eq("id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const memories = useQuery({
    queryKey: ["memories", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("memories")
        .select("id,content,enabled,created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    if (profile.data?.display_name) setDisplayName(profile.data.display_name);
  }, [profile.data?.display_name]);

  const saveProfile = useMutation({
    mutationFn: async (patch: { display_name?: string; memory_enabled?: boolean }) => {
      const { error } = await supabase
        .from("profiles")
        .update(patch)
        .eq("id", user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Tersimpan.");
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: () => toast.error("Gagal menyimpan."),
  });

  const addMemory = useMutation({
    mutationFn: async (content: string) => {
      const { error } = await supabase.from("memories").insert({ user_id: user!.id, content });
      if (error) throw error;
    },
    onSuccess: () => {
      setNewMemory("");
      void queryClient.invalidateQueries({ queryKey: ["memories"] });
    },
    onError: () => toast.error("Gagal menambah memory."),
  });

  const removeMemory = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("memories").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["memories"] }),
    onError: () => toast.error("Gagal menghapus memory."),
  });

  const clearChats = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("conversations").delete().eq("user_id", user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Semua percakapan dihapus.");
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
    onError: () => toast.error("Gagal menghapus percakapan."),
  });

  return (
    <AppShell title="Pengaturan" back>
      <div className="scrollbar-thin h-full min-w-0 overflow-x-hidden overflow-y-auto">
        <div className="mx-auto w-full min-w-0 max-w-2xl space-y-6 px-3 py-6 sm:space-y-8 sm:px-4 sm:py-8">
          <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="text-base font-semibold">Profil</h2>
            <p className="mt-1 text-xs text-muted-foreground">{user?.email}</p>
            <div className="mt-4 space-y-2">
              <Label htmlFor="displayName">Nama tampilan</Label>
              <Input
                id="displayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>
            <Button
              className="mt-4"
              disabled={saveProfile.isPending}
              onClick={() => saveProfile.mutate({ display_name: displayName })}
            >
              Simpan profil
            </Button>
          </section>

          <section className="rounded-xl border border-border bg-card p-5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold">Suara AI</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Jawab otomatis saat AI mengetik: suara mulai membaca sejak potongan awal jawaban,
                  tanpa menunggu jawaban selesai. Jika mati, gunakan tombol speaker pada tiap jawaban.
                </p>
              </div>
              <Switch
                checked={voice.autoPlay}
                onCheckedChange={(checked) => updateVoice({ autoPlay: checked })}
                aria-label="Jawab otomatis saat AI mengetik"
              />
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Sumber suara</Label>
                <Select
                  value={voice.source}
                  onValueChange={(v) => {
                    speech.resetFallback();
                    updateVoice({ source: v as typeof voice.source });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Otomatis (server, cadangan perangkat)</SelectItem>
                    <SelectItem value="server">Server (suara OpenAI)</SelectItem>
                    <SelectItem value="device">Perangkat (offline, selalu aktif)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Voice AI (server)</Label>
                <Select value={voice.voice} onValueChange={(v) => updateVoice({ voice: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {VOICES.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Suara perangkat</Label>
                <Select
                  value={voice.deviceVoice || "auto"}
                  onValueChange={(v) => updateVoice({ deviceVoice: v === "auto" ? "" : v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Otomatis" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Otomatis</SelectItem>
                    {deviceVoices.map((v) => (
                      <SelectItem key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Bahasa suara perangkat</Label>
                <Input
                  value={voice.lang}
                  onChange={(e) => updateVoice({ lang: e.target.value })}
                  placeholder="id-ID"
                />
              </div>
              <div className="space-y-2">
                <Label>Volume — {Math.round(voice.volume * 100)}%</Label>
                <Slider
                  value={[voice.volume]}
                  min={0}
                  max={1}
                  step={0.05}
                  onValueChange={([v]) => updateVoice({ volume: v ?? 1 })}
                />
              </div>
              <div className="space-y-2">
                <Label>Kecepatan bicara — {voice.speed.toFixed(2)}x</Label>
                <Slider
                  value={[voice.speed]}
                  min={0.5}
                  max={2}
                  step={0.05}
                  onValueChange={([v]) => updateVoice({ speed: v ?? 1 })}
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => speech.speakNow("Halo, ini contoh suara Anjar AI.")}
              >
                <Volume2 className="size-4" /> Tes suara
              </Button>
              <Button variant="ghost" onClick={() => speech.stop()}>
                Hentikan
              </Button>
            </div>
          </section>

          <section className="rounded-xl border border-border bg-card p-5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold">Tampilan</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Mode gelap atau terang untuk seluruh aplikasi.
                </p>
              </div>
              <Button variant="outline" onClick={toggleTheme}>
                {theme === "dark" ? (
                  <>
                    <Sun className="size-4" /> Mode terang
                  </>
                ) : (
                  <>
                    <Moon className="size-4" /> Mode gelap
                  </>
                )}
              </Button>
            </div>
          </section>


          <section className="rounded-xl border border-border bg-card p-5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold">Memory</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  AI hanya mengingat hal yang Anda simpan di sini.
                </p>
              </div>
              {profile.isLoading ? (
                <Skeleton className="h-6 w-11" />
              ) : (
                <Switch
                  checked={profile.data?.memory_enabled ?? true}
                  onCheckedChange={(checked) => saveProfile.mutate({ memory_enabled: checked })}
                />
              )}
            </div>

            <div className="mt-4 space-y-2">
              <Textarea
                value={newMemory}
                onChange={(e) => setNewMemory(e.target.value)}
                placeholder="Contoh: Saya seorang developer React yang lebih suka TypeScript."
                className="min-h-20"
              />
              <Button
                variant="outline"
                disabled={!newMemory.trim() || addMemory.isPending}
                onClick={() => addMemory.mutate(newMemory.trim())}
              >
                Tambah memory
              </Button>
            </div>

            <ul className="mt-5 space-y-2">
              {memories.isLoading ? (
                <Skeleton className="h-12 w-full" />
              ) : (memories.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">Belum ada memory tersimpan.</p>
              ) : (
                (memories.data ?? []).map((m) => (
                  <li
                    key={m.id}
                    className="flex items-start gap-3 rounded-lg border border-border p-3 text-sm"
                  >
                    <span className="flex-1">{m.content}</span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Hapus memory"
                      onClick={() => removeMemory.mutate(m.id)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </li>
                ))
              )}
            </ul>
          </section>

          <section className="rounded-xl border border-destructive/40 bg-card p-5">
            <h2 className="text-base font-semibold">Zona berbahaya</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Menghapus semua percakapan beserta pesannya. Tindakan ini tidak bisa dibatalkan.
            </p>
            <Button
              className="mt-4"
              variant="destructive"
              disabled={clearChats.isPending}
              onClick={() => {
                if (window.confirm("Hapus semua percakapan?")) clearChats.mutate();
              }}
            >
              <Trash2 className="size-4" /> Hapus semua percakapan
            </Button>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
