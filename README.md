# bbh

Big Berlin Hackathon

## Voice logo generator (proof of concept)

Talk to an agent about an existing startup or a fresh idea; it asks a few questions and draws logo candidates.

- **Gradium** turns your speech into text and the agent's replies into speech.
- **Gemini** is the agent's brain (`gemini-3.8-flash`) and draws a full raster logo concept (`gemini-nano-banana-2.1`).
- **F13 Espresso** draws the logo mark as SVG. It draws real things, not logos, so it gets one concrete subject ("a red fox, sitting") and the page sets the company name beside it.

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
- An F13 drawing can take a few minutes; the Gemini concept arrives first.
- Voice is hands-free but half-duplex: the microphone is muted while the agent thinks or speaks, so you cannot interrupt it yet.
- End-of-turn sensitivity is set by three constants at the top of `src/lib/voice.ts`.
- `/api/gradium-token` hands a speech token to anyone who can reach the server. Fine locally; add auth before deploying.

### Where things are

| File | What it does |
|---|---|
| `src/lib/server/brain.ts` | Agent prompt and its one tool, `generate_logos` |
| `src/lib/server/providers/` | Gemini image call, F13 Espresso call |
| `src/routes/api/` | `chat`, `logo`, `gradium-token` endpoints |
| `src/lib/voice.ts` | Microphone, speech-to-text, turn detection, speech playback |
| `src/routes/+page.svelte` | The one page |
| `src/env.ts` | Declares the three environment variables |
