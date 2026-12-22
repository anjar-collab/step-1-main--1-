import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { SpeechQueue, type SpeechState } from "@/lib/speech-queue";
import {
  DEFAULT_VOICE_SETTINGS,
  normalizeVoiceSettings,
  type VoiceSettings,
} from "@/lib/voice";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";

const STORAGE_KEY = "anjar-voice-settings";

type VoiceContextValue = {
  settings: VoiceSettings;
  update: (patch: Partial<VoiceSettings>) => void;
  speech: SpeechQueue;
  speechState: SpeechState;
  speakingId: string | null;
};

const VoiceContext = createContext<VoiceContextValue | null>(null);

export function useVoice() {
  const ctx = useContext(VoiceContext);
  if (!ctx) throw new Error("useVoice must be used inside <VoiceProvider>");
  return ctx;
}

function readLocal(): VoiceSettings {
  if (typeof window === "undefined") return DEFAULT_VOICE_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeVoiceSettings(JSON.parse(raw)) : DEFAULT_VOICE_SETTINGS;
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

export function VoiceProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [settings, setSettings] = useState<VoiceSettings>(DEFAULT_VOICE_SETTINGS);
  const [speechState, setSpeechState] = useState<SpeechState>("idle");
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    setSettings(readLocal());
  }, []);

  // Logged-in users keep their voice preferences in the database.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void (async () => {
      const { data } = await supabase
        .from("profiles")
        .select("voice_settings")
        .eq("id", user.id)
        .maybeSingle();
      if (cancelled || !data?.voice_settings) return;
      const remote = data.voice_settings as Record<string, unknown>;
      if (Object.keys(remote).length === 0) return;
      setSettings(normalizeVoiceSettings(remote));
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const speech = useMemo(
    () =>
      new SpeechQueue({
        getSettings: () => settingsRef.current,
        getToken: async () => {
          const { data } = await supabase.auth.getSession();
          return data.session?.access_token ?? null;
        },
        onState: (state, messageId) => {
          setSpeechState(state);
          setSpeakingId(state === "idle" ? null : messageId);
        },
        onError: (message) => toast.error(message),
      }),
    [],
  );

  useEffect(() => () => speech.stop(), [speech]);

  const update = useCallback(
    (patch: Partial<VoiceSettings>) => {
      setSettings((prev) => {
        const next = normalizeVoiceSettings({ ...prev, ...patch });
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          /* storage unavailable */
        }
        if (user) {
          void supabase.from("profiles").update({ voice_settings: next }).eq("id", user.id);
        }
        speech.setVolume(next.volume);
        return next;
      });
    },
    [user, speech],
  );

  const value = useMemo(
    () => ({ settings, update, speech, speechState, speakingId }),
    [settings, update, speech, speechState, speakingId],
  );

  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>;
}