import { Button } from "@/components/ui/button";
import type { SpeechState } from "@/lib/speech-queue";
import { useRecorder } from "@/lib/use-recorder";
import { cn } from "@/lib/utils";
import { Mic, MicOff, PhoneOff, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

type Props = {
  open: boolean;
  busy: boolean;
  speechState: SpeechState;
  muted: boolean;
  speakerOn: boolean;
  onMutedChange: (muted: boolean) => void;
  onSpeakerChange: (on: boolean) => void;
  onSend: (text: string) => void;
  onClose: () => void;
};

export function VoiceChat({
  open,
  busy,
  speechState,
  muted,
  speakerOn,
  onMutedChange,
  onSpeakerChange,
  onSend,
  onClose,
}: Props) {
  const recorder = useRecorder();
  const autoListenRef = useRef(false);

  const speaking = speechState === "speaking" || speechState === "loading";
  const status = recorder.transcribing
    ? "Memproses…"
    : recorder.recording
      ? "Mendengarkan…"
      : busy
        ? "Berpikir…"
        : speaking
          ? "Berbicara…"
          : "Ketuk mikrofon untuk bicara";

  const stopAndSend = async () => {
    try {
      const text = await recorder.stopAndTranscribe();
      if (!text) {
        toast.error("Tidak ada suara yang terdeteksi.");
        return;
      }
      onSend(text);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Transkripsi gagal.");
    }
  };

  const beginListening = async () => {
    try {
      await recorder.start();
    } catch (error) {
      onMutedChange(true);
      toast.error(error instanceof Error ? error.message : "Mikrofon tidak tersedia.");
    }
  };

  // Auto-resume listening exactly once after the assistant finished speaking.
  useEffect(() => {
    if (!open || muted) return;
    if (busy || speaking || recorder.recording || recorder.transcribing) {
      autoListenRef.current = true;
      return;
    }
    if (!autoListenRef.current) return;
    autoListenRef.current = false;
    void beginListening();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, muted, busy, speaking, recorder.recording, recorder.transcribing]);

  useEffect(() => {
    if (!open) {
      recorder.cancel();
      autoListenRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const bars = [0, 1, 2, 3, 4, 5, 6];

  return (
    <div className="fixed inset-0 z-50 flex min-h-0 max-w-full flex-col items-center justify-between overflow-hidden bg-background/95 px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))] backdrop-blur sm:py-12">
      {/* Status, seperti layar panggilan telepon */}
      <p className="text-sm text-muted-foreground">{status}</p>

      {/* Avatar dengan riak saat aktif */}
      <div className="relative flex items-center justify-center">
        {(recorder.recording || speaking) && (
          <>
            <span className="absolute size-36 animate-ping rounded-full bg-foreground/10 sm:size-40" />
            <span className="absolute size-44 animate-ping rounded-full bg-foreground/5 [animation-delay:300ms] sm:size-52" />
          </>
        )}
        <div className="relative flex size-32 items-center justify-center rounded-full border border-foreground/15 bg-foreground/5">
          <div className="flex items-end gap-1" aria-hidden>
            {bars.map((i) => {
              const active = recorder.recording ? recorder.level : speaking ? 0.6 : 0.12;
              const height = 8 + active * 44 * (0.4 + Math.abs(Math.sin((i + 1) * 1.3)));
              return (
                <span
                  key={i}
                  className={cn(
                    "w-1.5 rounded-full bg-foreground transition-all duration-150",
                    !recorder.recording && !speaking && "opacity-30",
                  )}
                  style={{ height: `${Math.min(56, height)}px` }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Kontrol seperti panggilan telepon */}
      <div className="flex w-full max-w-xs items-center justify-between">
        <Button
          variant="outline"
          size="icon-lg"
          className="rounded-full"
          aria-label={muted ? "Aktifkan mikrofon" : "Bisukan mikrofon"}
          onClick={() => {
            const next = !muted;
            onMutedChange(next);
            if (next) recorder.cancel();
          }}
        >
          {muted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
        </Button>

        <Button
          size="icon-lg"
          variant="destructive"
          className="size-16 rounded-full"
          aria-label="Akhiri panggilan"
          onClick={onClose}
        >
          <PhoneOff className="size-6" />
        </Button>

        <Button
          variant="outline"
          size="icon-lg"
          className="rounded-full"
          aria-label={speakerOn ? "Matikan speaker" : "Nyalakan speaker"}
          onClick={() => onSpeakerChange(!speakerOn)}
        >
          {speakerOn ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
        </Button>
      </div>

      {/* Tombol bicara utama */}
      <Button
        size="icon-lg"
        className={cn(
          "size-20 rounded-full",
          recorder.recording && "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        )}
        disabled={recorder.transcribing}
        aria-label={recorder.recording ? "Kirim rekaman" : "Mulai bicara"}
        onClick={() => {
          if (recorder.recording) void stopAndSend();
          else {
            onMutedChange(false);
            void beginListening();
          }
        }}
      >
        {recorder.recording ? (
          <span className="size-6 rounded-sm bg-current" />
        ) : (
          <Mic className="size-8" />
        )}
      </Button>
    </div>
  );
}