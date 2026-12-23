# Hal's Helpful Hub

Hal

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://step-1.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/d98b6189-56ce-4d54-b03c-b3fed625a577).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Optional AI services

The chat continues to work with its existing OpenRouter and built-in fallbacks when optional services are not configured. Keep all credentials in server-side environment variables; never put provider tokens in browser code.

Google sign-in uses Firebase Authentication to show the Google account chooser, then exchanges the Google ID token for a Supabase session so existing chat and database authorization continue to work. Enable Google in Firebase Authentication and add each app hostname (including `localhost` and `127.0.0.1` for local development) to Firebase's authorized domains. Also configure the same Google OAuth client in Supabase Authentication → Providers → Google.

| Variable | Purpose |
| --- | --- |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` | Public Firebase web-app configuration for Google sign-in. |
| `OPENROUTER_API_KEY` | Required for the primary chat model provider. |
| `POLLINATIONS_API_KEY` | Optional key for the keyless text fallback; improves reliability and usage limits. |
| `SEARXNG_URL` | Optional SearXNG instance for live web search. Without it, search falls back to DuckDuckGo and Indonesian Wikipedia; neither requires an API key. |
| `PAGE_READER_URL` | Optional HTTP page-reading service. It accepts a JSON POST containing `url` and `maxChars`, and returns JSON with a `text` field. |
| `PAGE_READER_TOKEN` | Optional bearer token for the configured page reader. |
| `HF_TOKEN` | Optional Hugging Face token for the final text-only model fallback. |
| `HF_MODEL` | Optional Hugging Face chat-completions model ID; defaults to `meta-llama/Llama-3.3-70B-Instruct`. |
| `COMFYUI_URL` | Optional base URL for a separately hosted ComfyUI server. |
| `COMFYUI_TOKEN` | Optional bearer token for ComfyUI. |
| `COMFYUI_WORKFLOW_JSON` | Optional ComfyUI API-format workflow JSON. |
| `COMFYUI_PROMPT_NODE_ID` | Workflow node whose input receives the prompt. |
| `COMFYUI_PROMPT_INPUT` | Prompt input name; defaults to `text`. |
| `COMFYUI_WIDTH_NODE_ID`, `COMFYUI_WIDTH_INPUT` | Optional workflow width node/input; input defaults to `width`. |
| `COMFYUI_HEIGHT_NODE_ID`, `COMFYUI_HEIGHT_INPUT` | Optional workflow height node/input; input defaults to `height`. |

Configure these as server-side environment values/secrets in the deployment environment. SearXNG, the page reader, Hugging Face inference, and ComfyUI are optional separately hosted services; this app does not run their servers inside its Cloudflare Worker. Image generation tries configured ComfyUI first, then the existing Lovable AI and Pollinations providers. Chat tries Hugging Face only after its existing model chain fails, and never for image-only requests. Provider failures fall through rather than disabling ordinary chat.

Run the focused integration tests with:

```sh
bun test tests/optional-ai-integrations.test.ts
```
