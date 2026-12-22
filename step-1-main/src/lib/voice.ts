export type VoiceOption = { id: string; label: string };

/** Voices actually served by openai/gpt-4o-mini-tts on the Lovable AI gateway. */
export const VOICES: VoiceOption[] = [
  { id: "alloy", label: "Alloy — netral" },
  { id: "ash", label: "Ash — hangat" },
  { id: "ballad", label: "Ballad — lembut" },
  { id: "coral", label: "Coral — ceria" },
  { id: "echo", label: "Echo — tenang" },
  { id: "fable", label: "Fable — naratif" },
  { id: "nova", label: "Nova — cerah" },
  { id: "onyx", label: "Onyx — dalam" },
  { id: "sage", label: "Sage — bijak" },
  { id: "shimmer", label: "Shimmer — ringan" },
  { id: "verse", label: "Verse — ekspresif" },
];

/** Where the audio comes from. "device" always works offline / without quota. */
export type VoiceSource = "auto" | "server" | "device";

export type VoiceSettings = {
  voice: string;
  autoPlay: boolean;
  volume: number; // 0..1
  speed: number; // 0.25..4
  source: VoiceSource;
  /** voiceURI of the preferred Web Speech (device) voice. */
  deviceVoice: string;
  lang: string;
};

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  voice: "alloy",
  autoPlay: false,
  volume: 1,
  speed: 1,
  source: "auto",
  deviceVoice: "",
  lang: "id-ID",
};

export function normalizeVoiceSettings(input: unknown): VoiceSettings {
  const value = (input ?? {}) as Partial<VoiceSettings>;
  const voice = VOICES.some((v) => v.id === value.voice)
    ? value.voice!
    : DEFAULT_VOICE_SETTINGS.voice;
  const source: VoiceSource =
    value.source === "server" || value.source === "device" || value.source === "auto"
      ? value.source
      : "auto";
  return {
    voice,
    autoPlay: typeof value.autoPlay === "boolean" ? value.autoPlay : false,
    volume: clamp(typeof value.volume === "number" ? value.volume : 1, 0, 1),
    speed: clamp(typeof value.speed === "number" ? value.speed : 1, 0.25, 4),
    source,
    deviceVoice: typeof value.deviceVoice === "string" ? value.deviceVoice : "",
    lang: typeof value.lang === "string" && value.lang ? value.lang : "id-ID",
  };
}

/** Resolves the device voice list, waiting for the async `voiceschanged` event. */
export function loadDeviceVoices(timeoutMs = 2000): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return resolve([]);
    const synth = window.speechSynthesis;
    const now = synth.getVoices?.() ?? [];
    if (now.length > 0) return resolve(now);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      synth.removeEventListener?.("voiceschanged", finish);
      resolve(synth.getVoices?.() ?? []);
    };
    synth.addEventListener?.("voiceschanged", finish);
    setTimeout(finish, timeoutMs);
  });
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Splits streaming text into speech-sized chunks at punctuation boundaries.
 * Returns the ready chunks plus the remainder that should stay buffered.
 */
export function splitSpeechChunks(
  buffer: string,
  { minChars = 60, maxChars = 320 }: { minChars?: number; maxChars?: number } = {},
): { chunks: string[]; rest: string } {
  const chunks: string[] = [];
  let rest = buffer;

  for (;;) {
    if (rest.length < minChars) break;
    let cut = -1;
    const window = rest.slice(0, maxChars);
    const punct = /[.!?…。！？\n](?=\s|$)/g;
    let m: RegExpExecArray | null;
    while ((m = punct.exec(window))) {
      if (m.index + 1 >= minChars) cut = m.index + 1;
    }
    if (cut === -1 && rest.length >= maxChars) {
      const comma = window.lastIndexOf(", ");
      const space = window.lastIndexOf(" ");
      cut = comma > minChars ? comma + 1 : space > minChars ? space : maxChars;
    }
    if (cut === -1) break;
    const piece = rest.slice(0, cut).trim();
    if (piece) chunks.push(piece);
    rest = rest.slice(cut).replace(/^\s+/, "");
  }

  return { chunks, rest };
}

const SYMBOLS: Array<[RegExp, string]> = [
  [/\\times|×/g, " kali "],
  [/\\cdot/g, " kali "],
  [/\\div|÷/g, " dibagi "],
  [/\\pm/g, " plus minus "],
  [/\\leq|≤/g, " kurang dari atau sama dengan "],
  [/\\geq|≥/g, " lebih dari atau sama dengan "],
  [/\\neq|≠/g, " tidak sama dengan "],
  [/\\approx|≈/g, " kira-kira sama dengan "],
  [/\\infty|∞/g, " tak hingga "],
  [/\\pi|π/g, " pi "],
  [/\\alpha/g, " alfa "],
  [/\\beta/g, " beta "],
  [/\\theta/g, " theta "],
  [/\\sum|∑/g, " jumlah dari "],
  [/\\int|∫/g, " integral "],
  [/\\ln/g, " logaritma natural "],
  [/\\log/g, " logaritma "],
  [/\\left|\\right|\\,|\\;|\\!|\\quad|\\qquad|\\displaystyle/g, " "],
  [/\s*=\s*/g, " sama dengan "],
  [/\s*\+\s*/g, " tambah "],
  [/(?<=[\w)\]])\s*-\s*(?=[\w(\[])/g, " kurang "],
  [/\s*\/\s*/g, " dibagi "],
];

/** Turns a LaTeX/math expression into something a TTS engine can read aloud. */
export function mathToWords(input: string) {
  let text = input;
  for (let i = 0; i < 4; i++) {
    text = text.replace(
      /\\(?:d?frac|tfrac)\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g,
      (_m, a: string, b: string) => ` ${a} per ${b} `,
    );
    text = text.replace(/\\sqrt\s*\{([^{}]*)\}/g, (_m, a: string) => ` akar dari ${a} `);
    text = text.replace(
      /\\sqrt\s*\[([^\]]*)\]\s*\{([^{}]*)\}/g,
      (_m, n: string, a: string) => ` akar pangkat ${n} dari ${a} `,
    );
    text = text.replace(/\^\s*\{?\s*2\s*\}?/g, " kuadrat ");
    text = text.replace(/\^\s*\{?\s*3\s*\}?/g, " pangkat tiga ");
    text = text.replace(/\^\s*\{([^{}]*)\}/g, (_m, a: string) => ` pangkat ${a} `);
    text = text.replace(/\^\s*(\w)/g, (_m, a: string) => ` pangkat ${a} `);
    text = text.replace(/_\s*\{([^{}]*)\}/g, (_m, a: string) => ` indeks ${a} `);
    text = text.replace(/_\s*(\w)/g, (_m, a: string) => ` indeks ${a} `);
  }
  for (const [pattern, replacement] of SYMBOLS) text = text.replace(pattern, replacement);
  return text
    .replace(/[{}\\$]/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Removes fenced code blocks from text that arrives incrementally (streaming).
 * `state.inCode` must be kept per message so a block opened in an earlier
 * chunk stays muted until its closing fence arrives.
 */
export function removeCodeIncremental(incoming: string, state: { inCode: boolean }): string {
  let out = "";
  let i = 0;
  while (i < incoming.length) {
    const backtick = incoming.indexOf("```", i);
    const tilde = incoming.indexOf("~~~", i);
    const idx = backtick === -1 ? tilde : tilde === -1 ? backtick : Math.min(backtick, tilde);
    if (idx === -1) {
      if (!state.inCode) out += incoming.slice(i);
      break;
    }
    if (!state.inCode) out += incoming.slice(i, idx);
    state.inCode = !state.inCode;
    i = idx + 3;
  }
  return out;
}

/** Strips markdown so the TTS engine doesn't read symbols out loud. */
export function textForSpeech(input: string) {
  let text = input
    // Code blocks (also unterminated ones while streaming) are skipped entirely.
    .replaceAll(/```[\s\S]*?```/g, " ")
    .replaceAll(/```[\s\S]*$/g, " ")
    .replaceAll(/~~~[\s\S]*?~~~/g, " ")
    .replaceAll(/^(?: {4}|\t).*$/gm, " ")
    .replaceAll(/`([^`]+)`/g, " ")
    .replaceAll(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replaceAll(/\[([^\]]+)\]\([^)]*\)/g, "$1");

  // Math: read the formula, not the raw LaTeX.
  text = text
    .replaceAll(/\$\$([\s\S]*?)\$\$/g, (_m, expr: string) => ` ${mathToWords(expr)} `)
    .replaceAll(/\\\[([\s\S]*?)\\\]/g, (_m, expr: string) => ` ${mathToWords(expr)} `)
    .replaceAll(/\\\(([\s\S]*?)\\\)/g, (_m, expr: string) => ` ${mathToWords(expr)} `)
    .replaceAll(/\$([^$\n]+)\$/g, (_m, expr: string) => ` ${mathToWords(expr)} `);

  return text
    .replaceAll(/^#{1,6}\s+/gm, "")
    .replaceAll(/^\s*[-*+]\s+/gm, "")
    .replaceAll(/(\*\*|__|\*|_|~~)/g, "")
    .replaceAll(/\|/g, " ")
    .replaceAll(/\s{2,}/g, " ")
    .trim();
}
