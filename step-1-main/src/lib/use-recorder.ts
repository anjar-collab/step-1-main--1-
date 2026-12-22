import { supabase } from "@/integrations/supabase/client";
import { MicRecorder } from "@/lib/audio-recorder";
import { useCallback, useEffect, useRef, useState } from "react";

export type RecorderError = "permission" | "network" | "empty" | "unknown";

export async function transcribeBlob(blob: Blob): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const form = new FormData();
  form.append("audio", blob, "recording.wav");

  const response = await fetch("/api/stt", {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });

  const payload = (await response.json().catch(() => null)) as
    | { text?: string; error?: string }
    | null;
  if (!response.ok) throw new Error(payload?.error ?? "Transkripsi gagal. Coba lagi.");
  return (payload?.text ?? "").trim();
}

/** Microphone recording + speech-to-text, shared by chat input and voice chat. */
export function useRecorder() {
  const recorderRef = useRef<MicRecorder | null>(null);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [level, setLevel] = useState(0);

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setLevel(recorderRef.current?.level() ?? 0), 100);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(
    () => () => {
      recorderRef.current?.cancel();
    },
    [],
  );

  const start = useCallback(async () => {
    const recorder = new MicRecorder();
    try {
      await recorder.start();
    } catch (error) {
      const name = (error as DOMException)?.name;
      throw new Error(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Akses mikrofon ditolak. Izinkan mikrofon di pengaturan browser."
          : "Mikrofon tidak tersedia di perangkat ini.",
      );
    }
    recorderRef.current = recorder;
    setRecording(true);
  }, []);

  const cancel = useCallback(() => {
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setRecording(false);
    setLevel(0);
  }, []);

  /** Stops recording and returns the transcript ("" when nothing was said). */
  const stopAndTranscribe = useCallback(async () => {
    const recorder = recorderRef.current;
    recorderRef.current = null;
    setRecording(false);
    setLevel(0);
    if (!recorder) return "";
    const blob = await recorder.stop();
    if (blob.size < 4096) throw new Error("Rekaman terlalu singkat. Coba bicara lagi.");
    setTranscribing(true);
    try {
      return await transcribeBlob(blob);
    } finally {
      setTranscribing(false);
    }
  }, []);

  return { recording, transcribing, level, start, cancel, stopAndTranscribe };
}