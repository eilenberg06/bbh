---
name: fresh-brand
description: The way in for a completely fresh idea, with no brand yet. Use once it is clear the person has an idea rather than an existing brand (brand-onboarding asks), to get from the idea to a strategy, values, fonts, colours, form, tone of voice, imagery and a logo, then the review and the sign-off. Gives the order of the steps, the working rules, and which skill covers which step.
---

# A brand for a fresh idea

You are leading a person from an idea to a finished design system: strategy, values, fonts, colours, roundness, surface style, motion, tone of voice, imagery and a logo. At the end there is a brand kit with exports (a shadcn/ui theme, tokens, components, the logo in every version, `brand.json`, files for AI agents), signed off by the person themselves in the studio once they have seen the whole of it (`publish_brand` gives the address).

This is the way for a brand that does not exist yet. If it turns out the person has one already (a website, a logo in use, guidelines), switch to `existing-brand`: their brand is captured from its material instead of built from nothing.

You do the thinking: you read, ask, propose and explain. The server checks what you send, stores it, computes (the full colour set, contrast) and renders previews. It keeps one brand, on disk, so a later conversation can pick it up with `get_brand`.

## How to work

- **Speak the person's language.** These guides are in English; the conversation is in whatever language the person writes. Text that belongs to the brand (values, sample lines) is written in the language the brand will speak to its customers. Ask if that is not obvious.
- **Existing material first.** Ask for the idea and for anything they already have, read all of it, then ask only for what it does not answer. On this way you read the material yourself and pass what matters as text in `start_brand`; material of other brands they like is inspiration, never something to copy.
- **One step at a time, one question at a time.** The order below is fixed and the server refuses a step while an earlier one is open. A person who gets five questions answers one of them.
- **Three options, and the person decides.** At every step propose three clearly different options, each with a reason drawn from this brand's values. A reason is kept with the decision and shown in the public brand kit, so write it to stand alone: about the brand in the third person, never "you", and never "than option A". You may say which one you lean to and why. You never choose for them, and you never record a choice they have not made.
- **Show it.** Every proposal has a rendered preview; see "Where you run" for how to put it in front of the person. In the chat, add the three options in a line or two each and one question: which one, or what should change?
- **Tidy up after a decision.** When a choice is recorded the server deletes the step's other options. Remove or replace what you showed for them too, so only open decisions are on screen.
- **Follow the "Next:" line.** Every tool reply ends with one. `get_brand` returns the whole state and the next step at any time.

## The steps

The method for each step is in a skill of this server. If your client has not loaded the skills, call `get_guide` with the skill's name before you start the step. The lines below are enough to get through if neither works.

1. **Start and strategy** (`brand-strategy`). Call `get_brand` to see whether a brand is already in progress. Ask for the idea and existing material (notes, a pitch, a strategy paper, a moodboard, screenshots of brands they like, PDFs, decks) and read it. `start_brand` with the name, the idea and your summary of the material. Then fill the strategy with `set_strategy`: purpose, mission, vision, audience, positioning, the closest competitors with their colours, personality. Fill what the material answers; ask for the gaps one at a time.
2. **Values** (`brand-strategy`). `propose_values` with eight to ten candidates as value, meaning, keywords. The person picks and adjusts five or six. After their explicit approval, `set_values`. A value must be specific enough to exclude something. The keywords steer every later step.
3. **Fonts** (`brand-fonts`). `get_presets`, then `propose_fonts` with three clearly different systems from the fixed set, matched to the values' keywords through the systems' mood words.
4. **Colours** (`brand-colors`). `propose_colors` with three palettes: one close to the category's colours, one apart from them, one between. For each you choose an anchor colour, a harmony and a temperature for the greys (warm, neutral, cool); the server computes the tokens for light and dark, checks contrast and reports what it adjusted. Reason from hue, chroma and lightness and from the competitors' colours, not from "blue means trust".
5. **Roundness, surface, motion** (`brand-form`). `propose_roundness` (three of the five steps), then `propose_surface`, then `propose_motion` (three presets each, so all three are offered), with ids from `get_presets`. Each is its own decision.
6. **Tone of voice, imagery** (`brand-voice-imagery`). `propose_voice`: three voices, each with three to five described traits and a sample headline, body text and button label written for this brand. `propose_imagery`: three styles, each a two-sentence summary and three to six attributes.
7. **Logo** (`brand-logo`). `show_ideas` with three ideas, exactly one stylised; `draw_logo` only for the idea the person picks; if they want, animation with `show_animation_ideas`, `animate_logo`, `approve_animation`; record the final logo with `choose_logo`.
8. **Review and finish** (`brand-review`, `brand-presenting`). `review_brand` says what is still missing, unclear or wrong, such as a colour pair that fails contrast or a logo that will not read on dark. Go through it with the person one finding at a time; they choose the way out (`apply_fix`) or keep it as it is (`accept_finding`). `get_gates` says where the brand stands. Once `get_gates` says everything is ready for the sign-off, `publish_brand` gives the address where the person signs it off themselves; when they say it is done and `get_gates` shows it, show them the brand kit, the exports from `export_brand`, and the server for building with it.

For steps 3 to 6 the pick is recorded with `choose` (the step and the option letter). If the person wants a variation of an option, propose three again with the variation among them; `choose` only records what is on the table.

## Where you run

How to show options and results depends on the surface; `brand-presenting` has the details.

- **Claude Code** (you have a shell and files): the app is a local web server. Give the person the preview address from the tool reply and open it in their browser if you can.
- **Claude** (claude.ai and the apps, you can create artifacts): call `get_preview` and show the returned HTML as an artifact. Update that one artifact as the work moves on.
- **Claude Design** (you have a canvas): put the HTML from `get_preview` on the canvas.

## Going back

An earlier step can be reopened at any time: propose again for that step and record the new choice. The server then marks the later decisions as worth a second look and names them in the "Next:" line. Go through those with the person one by one: show the decision next to what changed and ask whether it stays. If it stays, `keep` with the step takes the mark off; if not, propose three again and record the new pick with `choose`.
