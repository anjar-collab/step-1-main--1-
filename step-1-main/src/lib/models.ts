export type ModelMode = {
  id: string;
  label: string;
  description: string;
  model: string;
  fallback: string;
};

export const MODEL_MODES: ModelMode[] = [
  {
    id: "auto",
    label: "Auto",
    description: "Seimbang untuk semua tugas",
    model: "nvidia/nemotron-3-super-120b-a12b:free",
    fallback: "nvidia/nemotron-3.5-lightning:free",
  },
  {
    id: "fast",
    label: "Fast",
    description: "Jawaban cepat, biaya rendah",
    model: "google/gemma-4-26b-a4b-it:free",
    fallback: "nvidia/nemotron-3-super-120b-a12b:free",
  },
  {
    id: "reasoning",
    label: "Reasoning",
    description: "Analisis dan penalaran mendalam",
    model: "nvidia/nemotron-3-super-120b-a12b:free",
    fallback: "nvidia/nemotron-3.5-lightning:free",
  },
  {
    id: "vision",
    label: "Vision",
    description: "Memahami gambar dan dokumen",
    model: "google/gemma-4-31b-it:free",
    fallback: "google/gemma-4-26b-a4b-it:free",
  },
  {
    id: "coding",
    label: "Coding",
    description: "Menulis dan memperbaiki kode",
    model: "cohere/north-mini-code:free",
    fallback: "nvidia/nemotron-3-super-120b-a12b:free",
  },
];

export const DEFAULT_MODE = "auto";

export function resolveMode(id: string | null | undefined): ModelMode {
  return MODEL_MODES.find((m) => m.id === id) ?? MODEL_MODES[0]!;
}