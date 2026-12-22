# Real-Time Web Intelligence and AI Image Generation

## Goal
Extend the existing Anjar AI chat with real web research and ComfyUI image generation, while keeping chat, OpenRouter, image fallback, and current UI working.

## Build sequence
1. **Backend adapters:** Add server-only, Worker-compatible HTTP integrations for SearXNG, optional page-reading/Playwright service, optional Hugging Face inference, and ComfyUI. Read service URLs and credentials only from server environment variables; validate URLs, bound request size/time, and fail safely. Do not bundle Playwright or Transformers into the app runtime.
2. **Research flow:** Classify factual/informational prompts for automatic search, query SearXNG when configured, prioritize official sources, optionally retrieve page text through the configured reader, and include dated source links in the existing OpenRouter prompt. Preserve current keyless search as fallback and skip research for creative/image requests. Do not invent citations when sources are unavailable.
3. **Image flow:** Route image prompts through ComfyUI when configured; normalize Indonesian prompts through the existing language model, submit a workflow, poll for completion, and return the actual generated image in the existing chat stream. Keep current image sources as fallback when ComfyUI is not configured or unavailable. Add usable aspect-ratio, size, and style choices plus download/regenerate controls without replacing the chat experience.
4. **Connection and safety:** Document the required server environment settings and ComfyUI workflow/model prerequisites. Restrict outgoing service URLs to configured hosts, prevent arbitrary URL fetching, cap time and payloads, and keep provider failures from breaking ordinary chat.
5. **Verification:** Add focused tests for search routing/source handling and image-provider success/failure; run them, inspect preview build/runtime logs, and exercise the reachable chat/image paths. Report which external services could not be exercised because their URLs or models are not configured.

## Technical boundaries
- Existing TanStack Start server routes remain the app's integration boundary; API keys stay server-only.
- Cloudflare's runtime cannot host a local ComfyUI process, Playwright browser, or Transformers model. Those must be separately hosted services exposed by URLs; use HTTP adapters only.
- SearXNG and ComfyUI are optional deployments. Without their addresses, retain working existing search/image fallbacks and clearly document setup rather than claiming those services are connected.
