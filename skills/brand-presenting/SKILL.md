---
name: brand-presenting
description: How to show this server's options, the material read from a brand and the review's findings to the person, depending on where you run (Claude Code, Claude with artifacts, Claude Design), how to tidy up after a decision, and how to hand over the brand kit, the exports and the server for building at the end. Use whenever a propose tool has returned options, after choose, when showing what was read or found, and when the brand is finished or signed off.
---

# Showing options and results

A design decision is made by looking, so every proposal has to reach the person as a picture, not only as your description. The same holds for what was read from a brand's material and for most findings: a person confirms a colour by seeing it. The server renders the previews and keeps the files; getting them in front of the person depends on the surface you run on. Tell which one it is from the tools you have.

## By surface

**Claude Code** (you have a shell and can read files). The app is a web server, usually on the person's machine. Each propose tool replies with a preview address for the step, `get_brand` gives the address of the brand page, and the sources and the review name the addresses of logos, pictures and the captured website board. Give the person the address as a link and open it in their browser if you can (`open` on macOS, `xdg-open` on Linux, `start` on Windows, or a browser tool if you have one). The options page shows the three options side by side, each on top of everything decided so far, and can be switched between light and dark.

**Claude** (claude.ai and the apps; you can create artifacts). Addresses on the person's own machine (localhost) do not open from here; a server that is hosted can be linked to. Call `get_preview` with the step and show the HTML it returns as an HTML artifact, unchanged: it is one small self-contained page (a few kilobytes, styles inside, no scripts) that shows the three options in light and dark at once, so nothing has to be switched. Only if the person needs every detail, call it with `full: true` for the whole options page (100 to 400 KB). Call it once per page, when you are about to show it. Keep one artifact for the brand and update it at each step instead of creating a new one each time.

**Claude Design** (you have a canvas). Call `get_preview` with the step and place the returned HTML on the canvas. The compact preview is the default; use `full: true` only when the canvas can take a large document. When a step is decided, replace that frame instead of adding another.

If none of this is possible, describe the options in the chat as well as you can and say that a preview exists at the address in the tool reply.

## In the chat, every time

The preview carries the look; the chat carries the reasoning and the question. Keep it short:

- One or two lines per option: letter, title, the reason from the values, what it gives up.
- If you lean to one, say which and why, as an opinion.
- One question: which one, or what should change?

Do not paste the preview's HTML, long token lists or a tool's raw reply into the chat. If the tool reply includes a picture, look at it yourself first, so that what you say matches what the person sees.

## Showing what was read, and what was found

For a brand that already exists, the person has to see their own material as the server read it before anything is decided, and again when a finding is about it.

- **Colours** as hex values with what each is used for and how much ("#B4472B, buttons and links, about a tenth of the page"). Where you can make an artifact or a page, show them as swatches; a finding's ways out carry their colours for that.
- **Typefaces** by name, with where each was seen and whether it can be loaded (from Google Fonts, from the brand's own files, or not at all).
- **Logos and pictures** through the addresses `list_sources` and `get_source` give: link them in Claude Code, and in Claude describe what they show if the addresses cannot be opened.
- **A website** has the captured board at the address `list_sources` names ("Capture: ..."): the measured colours, type and shapes with their evidence, page by page. Point the person to it when they want to check a reading.
- **Evidence** with every claim: the page, the file, the place in it. "Seen on the home page and the bread page" lets them check; "the site uses" does not.

When the material disagrees with itself, show both sides next to each other, each with where it was seen, so the person compares the two and not your summary of them.

## One step, three options, their decision

Show one step at a time and wait. Three options, never one "recommendation" with two fillers, and never a choice recorded because the person said "looks good" about the whole page: ask which letter. If they want something that is not on the table, including a variation of an option ("B, but calmer"), propose three again with it among them; the new proposal replaces the open one. `choose` only records an option that is on the table. Options read from a brand's material may be fewer than three; the same holds for them: the person names the one.

## After a decision

When `choose` (or `set_values`, or `choose_logo`, or an `apply_fix`) records a decision, the server deletes the step's other options and their previews. Do the same on your side, so that only open decisions are on screen and nobody reads an old option as current:

- Claude Code: the options page of that step is finished; point the person to the next step's preview when it exists. Do not send them back to old addresses.
- Claude: replace the artifact's content with the next step's preview, or with the brand page so far, rather than leaving three discarded options in it.
- Claude Design: remove or replace the frame of the decided step.

Then confirm in one sentence what was decided and move on as the "Next:" line says.

## At the end

When everything is decided, show the finished brand page the same way as the previews (its address in Claude Code; `get_preview` with page `brand` as an artifact in Claude or on the canvas in Claude Design), then go through the review and the gates (`brand-review`). Once the person has looked at the whole design system and wants it signed off, they do that themselves in the studio, at the address `publish_brand` gives (it never signs off over MCP). When `get_gates` shows it signed off, three things are what the person takes away:

- **The brand kit**: the brand as a website of its own, in its own look. Story and values, the logo in every version with clear space and what not to do, the colours with every value to copy and their contrast, the typography, the voice with examples, the imagery, motion, every interface component in the brand's look, the brand at work (a landing page, a social post, a slide, a card), and the downloads. It is the page to send to anyone who works on the brand.
- **The downloads**: `export_brand` lists every export with what it is for, the command that installs it where there is one, and, for an export that is not available yet, what is missing. Depending on what the server offers, among them are `brand.json`, the shadcn/ui theme and its install command, design tokens for Figma, CSS and Tailwind, native colours for iOS and Android, components for React, Svelte and Vue, the logo pack, the written guidelines and a PDF, and files for AI agents (a rules file to paste into a project, a skill). Pass the addresses and commands on exactly as given and say in a few words what each is for; do not list files the reply does not name.
- **The server for building**: an MCP address a coding agent connects to, so what it builds uses the brand's tokens, components, logos and voice. It is this brand's own address, `/b/<brand>/mcp/<key>/build`, read-only, and the key in it is a secret: give it to the person only, never write it into a file, a commit or a public page, and say that the brand's team page shows it to copy and renews it if it got out. Say that Claude Code, Claude or another client can be connected to it; the kit's page about building with AI has the commands. The address you are connected to now (`/b/<brand>/mcp/<key>`, without `/build`) can change the brand: never pass it on for building.

Before the brand is signed off, the kit and the build server call it a draft; `export_brand` works at any time and says what is not ready yet. Say plainly what is missing rather than handing over a draft as finished.
