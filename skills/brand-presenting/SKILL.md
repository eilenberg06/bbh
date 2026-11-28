---
name: brand-presenting
description: How to show this server's options and results to the person, depending on where you run (Claude Code, Claude with artifacts, Claude Design), and how to tidy up after a decision. Use whenever a propose tool has returned options, after choose, and at the end for the brand page and exports.
---

# Showing options and results

A design decision is made by looking, so every proposal has to reach the person as a picture, not only as your description. The server renders the previews; getting them in front of the person depends on the surface you run on. Tell which one it is from the tools you have.

## By surface

**Claude Code** (you have a shell and can read files). The app is a web server on the person's machine. Each propose tool replies with a preview address for the step (`/brand/options/<step>`), and `get_brand` gives the address of the brand page. Give the person the address as a link and open it in their browser if you can (`open` on macOS, `xdg-open` on Linux, `start` on Windows, or a browser tool if you have one). The page shows the three options side by side, each on top of everything decided so far, and can be switched between light and dark.

**Claude** (claude.ai and the apps; you can create artifacts). The person cannot reach the server's pages from the chat. Call `get_preview` with the step and show the HTML it returns as an HTML artifact, unchanged: it is one self-contained page with its styles inside and no scripts. The reply is large, so call it once per page, when you are about to show it. Keep one artifact for the brand and update it at each step instead of creating a new one each time.

**Claude Design** (you have a canvas). Call `get_preview` with the step and place the returned HTML on the canvas. When a step is decided, replace that frame instead of adding another.

If none of this is possible, describe the options in the chat as well as you can and say that a preview exists at the address in the tool reply.

## In the chat, every time

The preview carries the look; the chat carries the reasoning and the question. Keep it short:

- One or two lines per option: letter, title, the reason from the values, what it gives up.
- If you lean to one, say which and why, as an opinion.
- One question: which one, or what should change?

Do not paste the preview's HTML or long token lists into the chat. If the tool reply includes a picture, look at it yourself first, so that what you say matches what the person sees.

## One step, three options, their decision

Show one step at a time and wait. Three options, never one "recommendation" with two fillers, and never a choice recorded because the person said "looks good" about the whole page: ask which letter. If they want something that is not on the table, including a variation of an option ("B, but calmer"), propose three again with it among them; the new proposal replaces the open one. `choose` only records an option that is on the table.

## After a decision

When `choose` (or `set_values`, or `choose_logo`) records a decision, the server deletes the step's other options and their previews. Do the same on your side, so that only open decisions are on screen and nobody reads an old option as current:

- Claude Code: the options page of that step is finished; point the person to the next step's preview when it exists. Do not send them back to old addresses.
- Claude: replace the artifact's content with the next step's preview, or with the brand page so far, rather than leaving three discarded options in it.
- Claude Design: remove or replace the frame of the decided step.

Then confirm in one sentence what was decided and move to the step in the "Next:" line.

## At the end

When the logo is chosen, call `export_brand`. Show the finished brand page the same way as the previews (its address in Claude Code; `get_preview` with page `brand` as an artifact in Claude or on the canvas in Claude Design). Then give the person what the reply lists, with the addresses and the command exactly as given: the command that installs the theme into a shadcn/ui project, the theme as a registry item and as CSS, `brand.json`, the logo as SVG and PNG and its animated version, and the page as a single HTML file, which prints to a PDF. Say in a few words what each is for. If the reply names exports that are not available yet, say what is missing.
