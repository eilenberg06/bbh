---
name: building-on-brand
description: How to build interfaces, pages and documents with this server's brand so they come out on brand. Use whenever you write UI code, styles or user-facing copy for a project that has this brand, before the first line, and again before you finish.
---

# Building on brand

You are building something for a brand you do not know. Everything you need is on this server, so do not guess: no colour, font, radius, shadow, duration, logo or line of copy of your own. What you build should look and read as if the brand's own team had made it.

This server serves one brand, at an address of its own (`/b/<brand>/mcp/<key>/build`); its instructions name the brand and the address. The key in the address is a secret: never write the address into the project (a committed `.mcp.json`, a README, code, a commit message). If a project config needs it, keep it in the person's local or user configuration, and if it got out, tell the person that the brand's team page renews it.

## 1. Read the design system first

Call `get_design_system` once at the start of the task and keep its answer in mind for the whole task. It is short on purpose. It gives:

- the install command for the theme and the colour roles with their class names,
- the typefaces, the radius, the surface (borders or shadows) and the motion,
- the voice in short, and the rules to build by.

If it says **DRAFT**, the brand is not published yet: build with it, and tell the person once that the brand may still change.

If the server has no brand, say so and stop inventing: build with neutral defaults and leave the brand to come.

## 2. Install the theme, once

Look at the project before you change it:

- **shadcn/ui** (a `components.json`): run the `npx shadcn@latest add <theme.json>` command from the design system. It installs the colours for light and dark, the radius, the fonts, shadows and motion.
- **Tailwind 4 without shadcn**, or **shadcn-svelte / shadcn-vue**: put `theme.css` into the global stylesheet as the design system says (its `@import` line goes first).
- **Anything else** (Tailwind 3, plain CSS, SCSS, SwiftUI, Compose, Figma): `get_tokens` with the format the project uses, and save the file it returns.

Do not keep a second set of colours beside the brand's. If the project already has colours of its own, map them onto the brand's roles instead of adding to them.

## 3. Use roles, not values

- Colours only through roles: `bg-background`, `text-foreground`, `bg-primary text-primary-foreground`, `bg-muted text-muted-foreground`, `border-border`; `var(--primary)` in plain CSS. Never a hex value, never `bg-blue-500`, never `bg-[#...]`.
- Text on a coloured role takes its `-foreground` partner, so contrast holds in light and dark.
- One primary action per view. The rest secondary, outline or ghost. Destructive only for deleting.
- Type: `font-heading` for headings, the default `font-sans` for text, `font-mono` for code. No other family.
- Corners: `rounded-sm` to `rounded-xl`, which follow the brand's radius. Never a pixel radius.
- Depth: if the design system says the brand is flat, separate with borders and `bg-card`, not shadows. Otherwise only `shadow-sm`, `shadow-md`, `shadow-lg`.
- Motion: the `transition-*` utilities already carry the brand's duration and curve. Do not set durations. Respect `prefers-reduced-motion`.
- Check dark mode: the `dark` class on `<html>` switches every role.

## 4. Use what exists before you build

- `list_components` for the project's framework, then `get_component` for the code. A brand block (hero, pricing, sign-in, footer, the logo as a component) is already in the brand's look; install it with the command given, or copy its files as they are.
- Where the server has no brand components for the framework, use the standard shadcn components (button, card, input, badge, dialog ...) with the theme: they then look like the brand.
- `list_assets` for the logo in all its versions (light, dark, one colour, favicon, app icons, link preview) and the brand's own pictures; `get_asset` for one file and the line of HTML that uses it. Use the files as they are. Never draw, recolour or stretch a logo. If there is no logo yet, set the brand's name as text in `font-heading` and tell the person.

## 5. Ask for the voice before you write copy

Before you write any text a person will read (headings, buttons, labels, empty states, error messages, emails), call `get_voice`. Write in that voice: match the samples' length and manner, keep to each trait's rule, use the brand's words. Never lorem ipsum, never "Welcome to our platform". Facts about the brand come from the design system, not from your imagination; where a fact is missing, leave a marked placeholder and say so.

## 6. Check before you finish

If your tool list has `check_on_brand`, run it on every file you created or changed (CSS, HTML, JSX, TSX, Svelte, Vue) and fix everything it reports, then run it again until it is clean. If it has `check_copy`, run your copy through it too.

If neither is offered, check by hand: search your changes for `#` colour values, `rgb(`, `oklch(`, Tailwind palette colours, `[...]` arbitrary values, `px` radii, `box-shadow`, `transition-duration` and `font-family`, and replace each with the brand's role or utility.

## 7. Tell the person

At the end, say in two or three lines what you used (theme, components, logo files), what was missing on the server and what you did instead, and, if the brand is a draft, that it may still change.
