# bbh

Big Berlin Hackathon

## Voice logo generator (proof of concept)

Talk to an agent about an existing startup or a fresh idea. It asks a few short questions, puts three logo ideas on screen (one of them always a stylised, geometric mark), draws the one you pick, checks its own drawing and redraws it if needed. Once you like it, it offers animation options A to C; you pick some or describe your own, all of them are built at once, and you can improve any of them or approve one.

- **Gradium** turns your speech into text and the agent's replies into speech.
- **Claude** (Anthropic, `claude-opus-5-5`) is the agent's brain, designs the stylised mark, reviews every drawing, and writes the SVG animation.
- **F13 Espresso** draws the logo mark as SVG. It draws real things, not logos, so the agent gives it one concrete subject ("a red fox, sitting") and the page sets the company name beside the drawing.

### Run

```bash
npm install
```

```bash
cp .env.example .env
```

Fill in the three keys in `.env`, then:

```bash
npm run dev
```

Open the page in Chrome, press **Start talking** and allow the microphone. Typing in the text box works too, with or without voice.

### Good to know

- The F13 key expires 48 hours after it was issued.
- Voice is hands-free but half-duplex: the microphone is muted while the agent thinks or speaks, so you cannot interrupt it yet.
- Speech-to-text can mishear names ("Brewly" came back as "Browley" in testing). Correct it by voice or type the name.
- End-of-turn sensitivity is set by three constants at the top of `src/lib/voice.ts`.
- A logo takes longer now: each drawing is reviewed, and redrawn up to two more times if the reviewer finds problems. The caption shows each drawing and the verdict.
- The brain runs at low effort to keep turns quick. For faster replies, change `MODEL` (for example to `claude-haiku-5-5`); `MODEL` now lives in `src/lib/server/claude.ts`.
- If a safety classifier declines a request, the Anthropic API retries it on a fallback model (`fallbacks: "default"` in `src/lib/server/claude.ts`).
- `/api/gradium-token` hands a speech token to anyone who can reach the server, and `/api/chat` spends your Anthropic credit. Fine locally; add auth before deploying.

### Where things are

| File | What it does |
|---|---|
| `src/lib/server/brain.ts` | Agent prompt and its tools: `show_ideas`, `draw_logo`, `show_animation_ideas`, `animate_logo`, `approve_animation` |
| `src/lib/server/logo.ts` | Draw, review and redraw loop; the animator |
| `src/lib/server/providers/f13.ts` | F13 Espresso call |
| `src/routes/api/` | `chat`, `logo`, `animate`, `gradium-token` endpoints |
| `src/lib/voice.ts` | Microphone, speech-to-text, turn detection, speech playback |
| `src/routes/+page.svelte` | The one page |
| `src/env.ts` | Declares the three environment variables |
