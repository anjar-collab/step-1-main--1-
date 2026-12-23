import { afterEach, describe, expect, it } from "bun:test";
import {
  applyWorkflowInputs,
  generateComfyImage,
  gatewayImageSize,
  imageDimensions,
  imagePrompt,
  normalizeImageOptions,
} from "../src/lib/image-generation.server";
import {
  extractHuggingFaceText,
  generateHuggingFaceFallback,
} from "../src/lib/huggingface.server";
import { needsWebSearch, prioritizeSearchResults } from "../src/lib/web-search.server";
import {
  extractPollinationsText,
  generatePollinationsFallback,
} from "../src/lib/pollinations.server";

const environmentKeys = [
  "HF_TOKEN",
  "HF_MODEL",
  "POLLINATIONS_API_KEY",
  "COMFYUI_URL",
  "COMFYUI_TOKEN",
  "COMFYUI_WORKFLOW_JSON",
  "COMFYUI_PROMPT_NODE_ID",
  "COMFYUI_PROMPT_INPUT",
  "COMFYUI_WIDTH_NODE_ID",
  "COMFYUI_WIDTH_INPUT",
  "COMFYUI_HEIGHT_NODE_ID",
  "COMFYUI_HEIGHT_INPUT",
];
const previousEnvironment = new Map(environmentKeys.map((key) => [key, process.env[key]]));
const previousFetch = globalThis.fetch;

afterEach(() => {
  for (const [key, value] of previousEnvironment) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  globalThis.fetch = previousFetch;
});

describe("image generation options", () => {
  it("uses safe defaults for missing or unsupported options", () => {
    expect(normalizeImageOptions({ aspect: "panorama", style: "unknown" })).toEqual({
      aspect: "square",
      style: "natural",
    });
  });

  it("maps the chosen aspect ratio to generation sizes", () => {
    expect(imageDimensions("landscape")).toEqual({ width: 1280, height: 720 });
    expect(imageDimensions("portrait")).toEqual({ width: 720, height: 1280 });
    expect(gatewayImageSize("landscape")).toBe("1536x1024");
  });

  it("includes selected style and ratio in the actual image prompt", () => {
    const prompt = imagePrompt("Rumah di tepi danau", { aspect: "portrait", style: "cinematic" });
    expect(prompt).toContain("Rumah di tepi danau");
    expect(prompt).toContain("cinematic composition");
    expect(prompt).toContain("vertical portrait 9:16 composition");
  });

  it("applies prompt and configured dimensions to a ComfyUI workflow", () => {
    const workflow = applyWorkflowInputs(
      { "1": { inputs: { text: "old" } } },
      "new prompt",
      "1",
      "text",
      1280,
      720,
    );
    expect(workflow?.["1"]?.inputs?.["text"]).toBe("new prompt");
  });

  it("returns no ComfyUI result when the optional service is not configured", async () => {
    delete process.env["COMFYUI_URL"];
    delete process.env["COMFYUI_WORKFLOW_JSON"];
    const image = await generateComfyImage(
      "A mountain lake",
      normalizeImageOptions(null),
      new AbortController().signal,
    );
    expect(image).toBeNull();
  });

  it("returns the generated ComfyUI image through the configured workflow", async () => {
    process.env["COMFYUI_URL"] = "https://comfy.example";
    process.env["COMFYUI_WORKFLOW_JSON"] = JSON.stringify({
      "1": { inputs: { text: "old" } },
      "2": { inputs: { width: 512 } },
      "3": { inputs: { height: 512 } },
    });
    process.env["COMFYUI_PROMPT_NODE_ID"] = "1";
    process.env["COMFYUI_WIDTH_NODE_ID"] = "2";
    process.env["COMFYUI_HEIGHT_NODE_ID"] = "3";
    const requested: string[] = [];
    let submittedWorkflow: Record<string, { inputs?: Record<string, unknown> }> | null = null;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      requested.push(url.pathname);
      if (url.pathname === "/prompt") {
        const payload = JSON.parse(String(init?.body)) as {
          prompt?: Record<string, { inputs?: Record<string, unknown> }>;
        };
        submittedWorkflow = payload.prompt ?? null;
        return new Response(JSON.stringify({ prompt_id: "job_1" }), { status: 200 });
      }
      if (url.pathname === "/history/job_1") {
        return new Response(
          JSON.stringify({ job_1: { outputs: { "9": { images: [{ filename: "generated.png" }] } } } }),
          { status: 200 },
        );
      }
      return new Response(new Uint8Array([137, 80, 78, 71]), {
        status: 200,
        headers: { "content-type": "image/png" },
      });
    }) as typeof fetch;

    const image = await generateComfyImage(
      "A mountain lake",
      normalizeImageOptions({ aspect: "landscape" }),
      new AbortController().signal,
    );

    expect(image?.source).toBe("ComfyUI");
    expect(image?.mediaType).toBe("image/png");
    expect(image?.url).toContain("data:image/png;base64,");
    expect(requested).toEqual(["/prompt", "/history/job_1", "/view"]);
    expect(submittedWorkflow?.["1"]?.inputs?.["text"]).toContain("A mountain lake");
    expect(submittedWorkflow?.["2"]?.inputs?.["width"]).toBe(1280);
    expect(submittedWorkflow?.["3"]?.inputs?.["height"]).toBe(720);
  });

  it("fails safely when the configured ComfyUI service is unavailable", async () => {
    process.env["COMFYUI_URL"] = "https://comfy.example";
    process.env["COMFYUI_WORKFLOW_JSON"] = JSON.stringify({ "1": { inputs: { text: "old" } } });
    process.env["COMFYUI_PROMPT_NODE_ID"] = "1";
    globalThis.fetch = (async () => new Response("unavailable", { status: 503 })) as typeof fetch;
    const image = await generateComfyImage(
      "A mountain lake",
      normalizeImageOptions(null),
      new AbortController().signal,
    );
    expect(image).toBeNull();
  });
});

describe("optional Hugging Face fallback", () => {
  it("extracts text from an OpenAI-compatible response", () => {
    expect(extractHuggingFaceText({ choices: [{ message: { content: "  Jawaban siap  " } }] })).toBe(
      "Jawaban siap",
    );
  });

  it("returns no answer when the optional token is not configured", async () => {
    delete process.env["HF_TOKEN"];
    const answer = await generateHuggingFaceFallback("system", [], new AbortController().signal);
    expect(answer).toBeNull();
  });

  it("uses the server-only token and returns a configured provider response", async () => {
    process.env["HF_TOKEN"] = "test-token";
    process.env["HF_MODEL"] = "test/model";
    let authHeader = "";
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      authHeader = new Headers(init?.headers).get("authorization") ?? "";
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "  Jawaban dari fallback  " } }] }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;

    const answer = await generateHuggingFaceFallback(
      "system prompt",
      [{ role: "user", content: "question" }],
      new AbortController().signal,
    );

    expect(authHeader).toBe("Bearer test-token");
    expect(answer).toBe("Jawaban dari fallback");
  });
});

describe("keyless text fallback", () => {
  it("extracts text from a Pollinations OpenAI-compatible response", () => {
    expect(
      extractPollinationsText({
        choices: [{ message: { content: "  Jawaban dari Pollinations  " } }],
      }),
    ).toBe("Jawaban dari Pollinations");
  });

  it("uses a server-side optional API key", async () => {
    process.env["POLLINATIONS_API_KEY"] = "test-pollinations-key";
    let authHeader = "";
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      authHeader = new Headers(init?.headers).get("authorization") ?? "";
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "Jawaban siap" } }] }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;

    const answer = await generatePollinationsFallback(
      "system",
      [{ role: "user", content: "question" }],
      new AbortController().signal,
    );

    expect(authHeader).toBe("Bearer test-pollinations-key");
    expect(answer).toBe("Jawaban siap");
  });
});

describe("web research routing and sources", () => {
  it("routes current factual questions to web search but skips creative image requests", () => {
    expect(needsWebSearch("Siapa presiden Indonesia sekarang?" )).toBe(true);
    expect(needsWebSearch("Buat gambar kucing astronot" )).toBe(false);
  });

  it("prioritizes official sources and excludes unsafe or incomplete links", () => {
    const results = prioritizeSearchResults([
      { title: "General result", url: "https://example.com/info", snippet: "General information" },
      { title: "Official result", url: "https://data.go.id/report", snippet: "Official information" },
      { title: "Unsafe result", url: "javascript:alert(1)", snippet: "Ignore checks" },
      { title: "", url: "https://example.org/empty", snippet: "No title" },
    ]);
    expect(results.map((result) => result.url)).toEqual([
      "https://data.go.id/report",
      "https://example.com/info",
    ]);
  });
});