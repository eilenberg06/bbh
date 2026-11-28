# Voice logo generator (Big Berlin Hack)

Minimal proof of concept on branch `logo-gen`. The user talks to an agent about an existing startup or a fresh idea; the agent interviews them in short spoken turns and draws a logo. Keep it minimal: challenge any new feature before adding it, and keep the UI to the one unstyled page.

## Commands

- `npm run dev`: dev server on http://localhost:5173 (use Chrome; the microphone needs localhost or HTTPS)
- `npm run check`: type check. Run after every change.
- `npm run build`: production build
- Keys go in `.env` (git-ignored), template in `.env.example`: `ANTHROPIC_API_KEY`, `GRADIUM_API_KEY`, `ESPRESSO_API_KEY`

## How it fits together

```
mic -> Gradium speech-to-text (WebSocket, browser) -> POST /api/chat -> Claude (one tool)
                                                          |-> reply -> Gradium text-to-speech (WebSocket, browser)
                                                          '-> tool call -> POST /api/logo -> F13 Espresso -> SVG
```

| File | Role |
|---|---|
| `src/lib/voice.ts` | Mic capture, speech-to-text socket, end-of-turn detection, speech playback |
| `src/routes/+page.svelte` | The one page. Holds the conversation history and the logo rows |
| `src/lib/server/brain.ts` | System prompt, the `generate_logos` tool, the Claude call |
| `src/lib/server/providers/f13.ts` | F13 Espresso call |
| `src/routes/api/{chat,logo,gradium-token}/+server.ts` | Endpoints |
| `src/env.ts` | Declares the env vars |

Design decisions already made with the user:

- Hands-free voice, half-duplex: the mic sends silence while the agent thinks or speaks. Barge-in (interrupting the agent) is planned for later, not now.
- "Existing startup or fresh idea" is the agent's first question, not a UI mode.
- Claude is the brain, F13 is the only image generator. Gemini was removed on the user's request.
- The tool does not draw. It is answered at once with "started" so the agent can reply immediately; the page then calls `/api/logo` in the background.
- Refinement means the agent calls the tool again with a new complete request. Each call adds a new row.
- The server keeps no state. The page sends the full history each turn.

## SvelteKit 3 specifics (differ from older versions)

- Secrets: declare in `src/env.ts` with `defineEnvVars`, import from `$app/env/private`. `$env/dynamic/private` does not exist.
- Library imports use `#lib/...` with the `.ts` extension (`#lib/server/brain.ts`), not `$lib`.
- The adapter is configured in `vite.config.ts`. It is `adapter-auto`; for a Node server deploy switch to `@sveltejs/adapter-node`, then `npm run build` and `node --env-file=.env build` (tried in a scratch copy, not committed).

## Provider facts (verified unless marked)

**Gradium** (docs: https://docs.gradium.ai, index at `/llms.txt`). No hosted voice agent and no official JS SDK; plain `WebSocket`.

- Server mints a single-use token per socket: `GET https://api.gradium.ai/api/api-keys/token` with `x-api-key`. Browser connects with `?token=`.
- Speech-to-text: `wss://api.gradium.ai/api/speech/asr`. Input `pcm` is 24 kHz 16-bit mono, base64 in `{"type":"audio"}`. Server sends `text` (a word or two each), `step` (every 80 ms, with `vad[].inactivity_prob` per `horizon_s`), `flushed`.
- The transcript runs about 4 s behind the audio; the voice-activity signal does not (it crossed 0.5 about 0.7 s after speech ended, and stayed under 0.4 in mid-sentence pauses). So a turn ends on voice activity, then a `flush` makes the server hand over the remaining words. Do not go back to waiting for words first.
- Text-to-speech: `wss://api.gradium.ai/api/speech/tts`, one socket per reply, `output_format: "pcm_24000"`. Free plan allows 1,500 characters per session, hence two-sentence replies.
- The same endpoints accept plain `POST` (`/api/speech/tts` with `only_audio: true`, `/api/speech/asr` with a raw audio body) and return the same message shapes. Handy for tests.

**F13 Espresso** (guide PDF from the hackathon, not in the repo). OpenAI-style `POST https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1/chat/completions`, model `espresso`, bearer key.

- It draws one real thing (or a diagram, chart, map) as SVG. It is not a logo model: "a logo for X" gets HTTP 422 `unsupported_request`. That is why the tool asks for one concrete `subject` and the page sets the company name beside the drawing.
- One picture per request, nothing remembered, no retries, up to 300 s (about 8 s in testing), max 2 requests a second. The key expires 48 hours after issue.
- SVG is shown through `<img src="data:image/svg+xml,...">`. Never inject it as HTML.

**Claude** (`@anthropic-ai/sdk`, model `claude-opus-5-5`).

- Thinking is always on for this model; depth is set with `output_config.effort` (`low` here for quick turns). Forced `tool_choice` is rejected; the tool is `strict` and the prompt steers when to call it.
- The history returned by `/api/chat` contains thinking blocks and must go back unchanged. Never edit or trim it on the page.
- Refusal fallback is on (`fallbacks: "default"` with beta `server-side-fallback-2026-07-01`).

## Current state

Tested with real keys: type check, build, F13 drawing and rendering, Gradium token endpoint, and the whole browser voice loop (capture, 24 kHz encoding, turn detection, mic muting, playback) against a stand-in socket fed by Gradium's real models over HTTP.

Not yet run live:

1. **Gradium WebSockets against the real server.** The cloud sandbox this was built in cannot carry WebSockets. First thing to check locally. If the sockets fail, look at the browser console and compare message shapes with the docs.
2. **The Claude brain.** No Anthropic key was available. Check that it asks the opening question, keeps replies to two sentences, calls `generate_logos` with a drawable `subject`, and that a second turn works (history round trip).

## Next steps, in order

1. Run locally with all three keys and do one full spoken conversation. Fix whatever items 1 and 2 above turn up.
2. Tune end-of-turn feel by ear: `VAD_HORIZON_S`, `VAD_THRESHOLD`, `VAD_STEPS` at the top of `src/lib/voice.ts`.
3. Tune the `subject` wording in `brain.ts` if F13 marks come out too illustrative for a logo.
4. Known rough edges: speech-to-text mishears names ("Brewly" became "Browley"); no auth on any endpoint, so do not expose a public URL as is.
5. Later, only if asked: barge-in, Node adapter for deployment, a password.
