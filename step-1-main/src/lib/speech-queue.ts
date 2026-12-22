import { textForSpeech, type VoiceSettings } from "@/lib/voice";

export type SpeechState = "idle" | "loading" | "speaking" | "paused";

type Task = { id: string; text: string };

/**
 * Streaming TTS pipeline: text chunks are queued, sent to the backend as soon
 * as they arrive, decoded from PCM and scheduled back-to-back on one
 * AudioContext so audio starts while the model is still generating text.
 */
export class SpeechQueue {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private sources = new Set<AudioBufferSourceNode>();
  private queue: Task[] = [];
  private seen = new Set<string>();
  private controllers = new Set<AbortController>();
  private running = false;
  private inputClosed = true;
  private playhead = 0;
  private sessionId = 0;
  private state: SpeechState = "idle";
  private doneTimer: ReturnType<typeof setTimeout> | null = null;
  /** Set once the server TTS is unavailable; falls back to the device voice. */
  private browserMode = false;
  private warnedFallback = false;
  private utterance: SpeechSynthesisUtterance | null = null;

  constructor(
    private options: {
      getSettings: () => VoiceSettings;
      getToken: () => Promise<string | null>;
      onState: (state: SpeechState, messageId: string | null) => void;
      onError: (message: string) => void;
    },
  ) {}

  messageId: string | null = null;

  private setState(state: SpeechState) {
    if (this.state === state) return;
    this.state = state;
    this.options.onState(state, this.messageId);
  }

  /** Begins a new speech session, cancelling anything currently playing. */
  begin(messageId: string) {
    this.stop();
    this.sessionId += 1;
    this.messageId = messageId;
    this.inputClosed = false;
    this.setState("loading");
  }

  isActiveFor(messageId: string) {
    return this.messageId === messageId && this.state !== "idle";
  }

  /** Adds a chunk of text; deduplicated by chunk id. */
  push(messageId: string, chunkId: string, text: string) {
    if (this.messageId !== messageId) return;
    const clean = textForSpeech(text).trim();
    if (!clean) return;
    const key = `${this.sessionId}:${chunkId}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.queue.push({ id: key, text: clean });
    void this.drain();
  }

  /** Signals that no more text will arrive for the current message. */
  end(messageId: string) {
    if (this.messageId !== messageId) return;
    this.inputClosed = true;
    this.checkDone();
  }

  pause() {
    if (this.state !== "speaking" && this.state !== "loading") return;
    if (this.browserMode) {
      try {
        window.speechSynthesis.pause();
      } catch {
        /* ignore */
      }
    } else {
      void this.ctx?.suspend();
    }
    this.setState("paused");
  }

  resume() {
    if (this.state !== "paused") return;
    if (this.browserMode) {
      try {
        window.speechSynthesis.resume();
      } catch {
        /* ignore */
      }
    } else {
      void this.ctx?.resume();
    }
    this.setState("speaking");
  }

  stop() {
    this.sessionId += 1;
    this.queue = [];
    this.seen.clear();
    this.inputClosed = true;
    for (const controller of this.controllers) controller.abort();
    this.controllers.clear();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore */
      }
    }
    this.utterance = null;
    for (const source of this.sources) {
      try {
        source.onended = null;
        source.stop();
      } catch {
        /* already stopped */
      }
    }
    this.sources.clear();
    this.playhead = 0;
    this.running = false;
    if (this.doneTimer) clearTimeout(this.doneTimer);
    this.doneTimer = null;
    void this.ctx?.resume().catch(() => {});
    this.setState("idle");
    this.messageId = null;
  }

  /** Clears the "server TTS is down" latch so the server voice is retried. */
  resetFallback() {
    this.browserMode = false;
    this.warnedFallback = false;
  }

  /** Speaks a one-off phrase (used by the voice test button in Settings). */
  speakNow(text: string, id = `test-${Date.now()}`) {
    this.begin(id);
    this.push(id, "0", text);
    this.end(id);
  }

  setVolume(volume: number) {
    if (this.gain) this.gain.gain.value = volume;
  }

  private async ensureContext() {
    if (!this.ctx) {
      const Ctor: typeof AudioContext =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor({ sampleRate: 24_000 });
      this.gain = this.ctx.createGain();
      this.gain.connect(this.ctx.destination);
    }
    this.gain!.gain.value = this.options.getSettings().volume;
    if (this.ctx.state === "suspended" && this.state !== "paused") {
      await this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private async drain() {
    if (this.running) return;
    this.running = true;
    const session = this.sessionId;

    while (this.queue.length > 0 && session === this.sessionId) {
      const task = this.queue.shift()!;
      try {
        await this.speak(task, session);
      } catch (error) {
        if (session !== this.sessionId) break;
        if ((error as Error)?.name === "AbortError") break;
        console.error("TTS chunk gagal", error);
        this.options.onError(
          error instanceof Error ? error.message : "Suara AI gagal diputar.",
        );
        this.stop();
        return;
      }
    }

    this.running = false;
    if (session === this.sessionId) this.checkDone();
  }

  private async speak(task: Task, session: number) {
    const settings = this.options.getSettings();
    if (this.browserMode || settings.source === "device") {
      await this.speakWithDevice(task, session);
      return;
    }
    const token = await this.options.getToken();
    const controller = new AbortController();
    this.controllers.add(controller);

    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ text: task.text, voice: settings.voice, speed: settings.speed }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const detail = (await response.json().catch(() => null)) as
          | { error?: string; fallback?: boolean }
          | null;
        if (this.canUseDeviceVoice()) {
          this.browserMode = true;
          if (!this.warnedFallback) {
            this.warnedFallback = true;
            this.options.onError(detail?.error ?? "Memakai suara perangkat.");
          }
          this.controllers.delete(controller);
          await this.speakWithDevice(task, session);
          return;
        }
        throw new Error(detail?.error ?? "Suara AI gagal diputar.");
      }

      const ctx = await this.ensureContext();
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      let pending = new Uint8Array(0);

      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (session !== this.sessionId) {
          void reader.cancel();
          return;
        }
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          let event: { type?: string; audio?: string };
          try {
            event = JSON.parse(payload);
          } catch {
            continue;
          }
          if (event.type !== "speech.audio.delta" || !event.audio) continue;
          const binary = atob(event.audio);
          const incoming = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) incoming[i] = binary.charCodeAt(i);
          pending = this.schedule(ctx, pending, incoming);
        }
      }
    } finally {
      this.controllers.delete(controller);
    }
  }

  private canUseDeviceVoice() {
    return typeof window !== "undefined" && "speechSynthesis" in window;
  }

  /** Speaks one chunk with the device (Web Speech) voice, resolving when done. */
  private speakWithDevice(task: Task, session: number) {
    return new Promise<void>((resolve) => {
      if (session !== this.sessionId || !this.canUseDeviceVoice()) return resolve();
      const settings = this.options.getSettings();
      const synth = window.speechSynthesis;
      const utterance = new SpeechSynthesisUtterance(task.text);
      const lang = settings.lang || "id-ID";
      utterance.lang = lang;
      // Slightly slower than robotic default + tiny pitch variation sounds more human.
      utterance.rate = Math.min(2, Math.max(0.5, settings.speed * 0.95));
      utterance.pitch = 1 + (Math.random() * 0.06 - 0.03);
      utterance.volume = Math.min(1, Math.max(0, settings.volume));
      const voices = synth.getVoices?.() ?? [];
      const prefix = lang.slice(0, 2).toLowerCase();
      const natural = /natural|neural|online|google|premium|enhanced|siri/i;
      const sameLang = voices.filter((v) => v.lang?.toLowerCase().startsWith(prefix));
      const preferred =
        (settings.deviceVoice
          ? voices.find((v) => v.voiceURI === settings.deviceVoice)
          : undefined) ??
        sameLang.find((v) => natural.test(v.name)) ??
        sameLang.find((v) => !v.localService) ??
        sameLang[0] ??
        voices.find((v) => v.lang?.toLowerCase().startsWith("en"));
      if (preferred) {
        utterance.voice = preferred;
        utterance.lang = preferred.lang || lang;
      }

      let settled = false;
      // Chrome/Android silently pause long utterances; nudge the engine.
      const keepAlive = setInterval(() => {
        if (this.state === "paused") return;
        try {
          synth.resume();
        } catch {
          /* ignore */
        }
      }, 8000);
      const finish = () => {
        if (settled) return;
        settled = true;
        clearInterval(keepAlive);
        this.utterance = null;
        resolve();
      };
      utterance.onstart = () => {
        if (this.state === "loading") this.setState("speaking");
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      this.utterance = utterance;
      try {
        synth.resume();
        synth.speak(utterance);
        if (this.state === "loading") this.setState("speaking");
      } catch {
        finish();
      }
      // Safety net: some mobile engines never fire onend.
      const guard = Math.max(4000, task.text.length * 90);
      setTimeout(finish, guard);
    });
  }

  private schedule(ctx: AudioContext, pending: Uint8Array, incoming: Uint8Array) {
    const bytes = new Uint8Array(pending.length + incoming.length);
    bytes.set(pending);
    bytes.set(incoming, pending.length);
    const usable = bytes.length - (bytes.length % 2);
    const rest = bytes.slice(usable);
    if (usable === 0) return rest;

    const samples = new Int16Array(bytes.buffer, 0, usable / 2);
    const floats = Float32Array.from(samples, (s) => s / 32_768);
    const buffer = ctx.createBuffer(1, floats.length, 24_000);
    buffer.copyToChannel(floats, 0);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.gain!);

    if (this.playhead === 0 || this.playhead < ctx.currentTime) {
      this.playhead = ctx.currentTime + 0.08;
    }
    source.start(this.playhead);
    this.playhead += buffer.duration;
    this.sources.add(source);
    source.onended = () => {
      this.sources.delete(source);
      this.checkDone();
    };
    if (this.state === "loading") this.setState("speaking");
    return rest;
  }

  /** "Finished" only once the entire audio queue has played out. */
  private checkDone() {
    if (this.doneTimer) clearTimeout(this.doneTimer);
    this.doneTimer = setTimeout(() => {
      if (this.state === "paused" || this.state === "idle") return;
      const drained =
        this.inputClosed &&
        !this.running &&
        this.queue.length === 0 &&
        this.controllers.size === 0 &&
        this.sources.size === 0;
      if (!drained) return;
      const ctx = this.ctx;
      if (ctx && this.playhead > ctx.currentTime + 0.05) return;
      this.playhead = 0;
      this.setState("idle");
      this.messageId = null;
    }, 120);
  }
}