export type ImageOptions = {
  aspect: "square" | "landscape" | "portrait";
  style: "natural" | "cinematic" | "illustration";
};

export type GeneratedImage = {
  url: string;
  mediaType: string;
  source: string;
};

type WorkflowNode = { inputs?: Record<string, unknown> };
type Workflow = Record<string, WorkflowNode>;

const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
const GENERATION_TIMEOUT_MS = 55_000;
export const DEFAULT_IMAGE_OPTIONS: ImageOptions = { aspect: "square", style: "natural" };

export function normalizeImageOptions(value: unknown): ImageOptions {
  if (!value || typeof value !== "object") return { ...DEFAULT_IMAGE_OPTIONS };
  const options = value as Record<string, unknown>;
  return {
    aspect:
      options["aspect"] === "landscape" || options["aspect"] === "portrait" || options["aspect"] === "square"
        ? options["aspect"]
        : DEFAULT_IMAGE_OPTIONS.aspect,
    style:
      options["style"] === "cinematic" || options["style"] === "illustration" || options["style"] === "natural"
        ? options["style"]
        : DEFAULT_IMAGE_OPTIONS.style,
  };
}

export function imageDimensions(aspect: ImageOptions["aspect"]) {
  if (aspect === "landscape") return { width: 1280, height: 720 };
  if (aspect === "portrait") return { width: 720, height: 1280 };
  return { width: 1024, height: 1024 };
}

export function gatewayImageSize(aspect: ImageOptions["aspect"]) {
  if (aspect === "landscape") return "1536x1024";
  if (aspect === "portrait") return "1024x1536";
  return "1024x1024";
}

export function imagePrompt(prompt: string, options: ImageOptions) {
  const style = {
    natural: "photorealistic, natural lighting, detailed",
    cinematic: "cinematic composition, dramatic lighting, high detail",
    illustration: "polished digital illustration, expressive colors, clean details",
  }[options.style];
  const aspect = {
    square: "square 1:1 composition",
    landscape: "wide landscape 16:9 composition",
    portrait: "vertical portrait 9:16 composition",
  }[options.aspect];
  return `${prompt.slice(0, 900)}\n\nVisual direction: ${style}; ${aspect}.`;
}

export function applyWorkflowInputs(
  source: unknown,
  prompt: string,
  promptNodeId: string,
  promptInput: string,
  width: number,
  height: number,
) {
  if (!source || typeof source !== "object" || Array.isArray(source)) return null;
  const workflow = JSON.parse(JSON.stringify(source)) as Workflow;
  const node = workflow[promptNodeId];
  if (!node?.inputs || !(promptInput in node.inputs)) return null;
  node.inputs[promptInput] = prompt;

  const widthNodeId = process.env["COMFYUI_WIDTH_NODE_ID"];
  const widthInput = process.env["COMFYUI_WIDTH_INPUT"] ?? "width";
  if (widthNodeId && workflow[widthNodeId]?.inputs && widthInput in workflow[widthNodeId].inputs) {
    workflow[widthNodeId].inputs[widthInput] = width;
  }
  const heightNodeId = process.env["COMFYUI_HEIGHT_NODE_ID"];
  const heightInput = process.env["COMFYUI_HEIGHT_INPUT"] ?? "height";
  if (heightNodeId && workflow[heightNodeId]?.inputs && heightInput in workflow[heightNodeId].inputs) {
    workflow[heightNodeId].inputs[heightInput] = height;
  }
  return workflow;
}

function configuredBase() {
  const raw = process.env["COMFYUI_URL"];
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password || url.search || url.hash) return null;
    url.pathname = url.pathname.replace(/\/+$/, "");
    return url;
  } catch {
    return null;
  }
}

function endpoint(base: URL, path: string) {
  const prefix = base.pathname.replace(/\/+$/, "");
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return new URL(`${prefix}${suffix}`, base.origin);
}

function comfyHeaders(json = false) {
  const token = process.env["COMFYUI_TOKEN"];
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function firstImage(history: unknown) {
  if (!history || typeof history !== "object") return null;
  const entries = Object.values(history as Record<string, unknown>);
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const outputs = (entry as { outputs?: unknown }).outputs;
    if (!outputs || typeof outputs !== "object") continue;
    for (const output of Object.values(outputs as Record<string, unknown>)) {
      const images = output && typeof output === "object" ? (output as { images?: unknown }).images : null;
      if (!Array.isArray(images)) continue;
      const image = images.find(
        (item) => item && typeof item === "object" && typeof (item as { filename?: unknown }).filename === "string",
      ) as { filename: string; subfolder?: string; type?: string } | undefined;
      if (image) return image;
    }
  }
  return null;
}

async function wait(ms: number, signal: AbortSignal) {
  if (signal.aborted) throw new Error("Aborted");
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new Error("Aborted"));
    }, { once: true });
  });
}

function toDataUrl(bytes: Uint8Array, mediaType: string) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return `data:${mediaType};base64,${btoa(binary)}`;
}

/** Optional HTTP adapter for a separately hosted ComfyUI instance. */
export async function generateComfyImage(
  prompt: string,
  options: ImageOptions,
  signal: AbortSignal,
): Promise<GeneratedImage | null> {
  const base = configuredBase();
  const rawWorkflow = process.env["COMFYUI_WORKFLOW_JSON"];
  if (!base || !rawWorkflow) return null;

  const workflowTemplate = (() => {
    try {
      return JSON.parse(rawWorkflow) as unknown;
    } catch {
      return null;
    }
  })();
  const promptNodeId = process.env["COMFYUI_PROMPT_NODE_ID"];
  if (!promptNodeId) return null;
  const size = imageDimensions(options.aspect);
  const workflow = applyWorkflowInputs(
    workflowTemplate,
    prompt,
    promptNodeId,
    process.env["COMFYUI_PROMPT_INPUT"] ?? "text",
    size.width,
    size.height,
  );
  if (!workflow) return null;

  const timeout = AbortSignal.timeout(GENERATION_TIMEOUT_MS);
  const combinedSignal = AbortSignal.any([signal, timeout]);
  try {
    const started = await fetch(endpoint(base, "/prompt"), {
      method: "POST",
      headers: comfyHeaders(true),
      body: JSON.stringify({ prompt: workflow, client_id: crypto.randomUUID() }),
      signal: combinedSignal,
      redirect: "error",
    });
    if (!started.ok) return null;
    const { prompt_id: promptId } = (await started.json()) as { prompt_id?: unknown };
    if (typeof promptId !== "string" || !/^[a-zA-Z0-9_-]{1,120}$/.test(promptId)) return null;

    const deadline = Date.now() + GENERATION_TIMEOUT_MS;
    let image: ReturnType<typeof firstImage> = null;
    while (Date.now() < deadline && !combinedSignal.aborted) {
      await wait(1000, combinedSignal);
      const status = await fetch(endpoint(base, `/history/${encodeURIComponent(promptId)}`), {
        headers: comfyHeaders(),
        signal: combinedSignal,
        redirect: "error",
      });
      if (!status.ok) continue;
      image = firstImage(await status.json());
      if (image) break;
    }
    if (!image || combinedSignal.aborted) return null;

    const viewUrl = endpoint(base, "/view");
    viewUrl.searchParams.set("filename", image.filename);
    viewUrl.searchParams.set("subfolder", image.subfolder ?? "");
    viewUrl.searchParams.set("type", image.type ?? "output");
    const response = await fetch(viewUrl, {
      headers: comfyHeaders(),
      signal: combinedSignal,
      redirect: "error",
    });
    const mediaType = response.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
    if (!response.ok || !mediaType.startsWith("image/")) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || bytes.length > IMAGE_MAX_BYTES) return null;
    return { url: toDataUrl(bytes, mediaType), mediaType, source: "ComfyUI" };
  } catch (error) {
    if (signal.aborted) throw error;
    console.error("ComfyUI image generation unavailable", error instanceof Error ? error.message : "request failed");
    return null;
  }
}