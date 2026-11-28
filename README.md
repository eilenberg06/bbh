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

### MCP server (proof of concept)

The agent's five tools are also offered over MCP, at `http://localhost:5173/mcp` while the app runs. To add it to Claude Code:

```bash
claude mcp add --transport http bbh-logo http://localhost:5173/mcp
```

- Same tools and inputs as the voice agent. They are defined once in `src/lib/server/tools.ts`.
- `draw_logo` and `animate_logo` wait until the result is ready, then return a preview image and a link to the SVG file. Both can take a minute or more (not yet measured with the real Claude API); if your MCP client gives up earlier, raise its tool timeout.
- What was drawn is kept in memory only, shared by everyone connected, and gone after a restart. It is separate from the web page.
- No login, and it spends your Anthropic and F13 credit. It only answers on `localhost`.

### Brand builder for a fresh idea (branch `fresh-design-onboarding`)

Over the same MCP endpoint, Claude can lead you from an idea to a design system: strategy, values, fonts, colours, roundness, surface, motion, tone of voice, imagery, logo. You get three options at every step and pick; the result is a page at `/brand` with exports.

1. Connect the MCP server (see above) and start with the prompt `fresh-brand`. In Claude Code it appears as a slash command of the server.
2. Bring what you have: notes, a pitch, images, PDFs. Claude reads them first and only asks for what is missing.
3. Each step puts three options on a page such as `http://localhost:5173/brand/options/colors`. Tell Claude which one you want.
4. At the end, `http://localhost:5173/brand` shows the brand. From there: `brand.json`, the logo as SVG and PNG, the page as one HTML file, and a shadcn/ui theme you install with

```bash
npx shadcn@latest add http://localhost:5173/brand/export/theme.json
```

- The visual system follows shadcn/ui: its colour roles for light and dark, radius, fonts, shadows.
- Fonts come from a fixed set of 13 systems. Colours are computed from a brand colour, a harmony and a grey temperature, and checked for contrast.
- There is one brand at a time, kept in `./data` (or `DATA_DIR`). Starting a new one discards the old one and its logos.
- Not tried yet in a real MCP client, and not deployed. To run it on a host: a Node server with a disk, `DATA_DIR` on that disk, `ORIGIN` set to the public address, and `MCP_KEY` to open `https://<host>/mcp/<key>`.

### Where things are

| File | What it does |
|---|---|
| `src/lib/server/tools.ts` | The tools, shared by the agent and MCP: `show_ideas`, `draw_logo`, `show_animation_ideas`, `animate_logo`, `approve_animation` |
| `src/lib/server/brain.ts` | Agent prompt and the conversation |
| `src/lib/server/mcp.ts`, `src/lib/server/board.ts` | MCP server, and the state and work behind it |
| `src/routes/mcp/` | MCP endpoint and the SVG files it links to |
| `src/lib/server/logo.ts` | Draw, review and redraw loop; the animator |
| `src/lib/server/providers/f13.ts` | F13 Espresso call |
| `src/routes/api/` | `chat`, `logo`, `animate`, `gradium-token` endpoints |
| `src/lib/voice.ts` | Microphone, speech-to-text, turn detection, speech playback |
| `src/routes/+page.svelte` | The one page |
| `src/env.ts` | Declares the three environment variables |
