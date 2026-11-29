---
name: brand-colors
description: The method for deriving three colour palettes for a brand from its values and its competitors' colours. Use for the colours step, before calling propose_colors. You choose an anchor colour, a harmony and a temperature for the greys per option; the server computes the shadcn/ui tokens for light and dark and checks contrast.
---

# Colours

You make a few decisions per option; the server does the arithmetic. From an anchor colour, a harmony and a temperature for the greys it computes the full shadcn/ui token set (background, foreground, primary, secondary, muted, accent, destructive, border, ring, chart colours) for light and dark, checks the text contrast against WCAG AA, and shifts lightness where a pair fails. Its reply says what it adjusted.

## A brand that already exists

Its colours are read from its material and adopted as they are: the brand colour exactly as measured, its own background and text colours, completed for what a website never shows (dark mode, charts) and checked for contrast. What fails, or where the guideline and the site disagree, comes back as findings with repaired and computed alternatives (see `brand-review`); the person chooses. Use the method below only where the material shows no clear brand colour, or where the person wants a change. If they have a brand colour, keep it as the anchor of the option closest to what they have, and say in every reason what the option changes about the colours their customers know.

## Why not "blue means trust"

Tables that assign a meaning to each hue are weakly supported, and they send every brand in a category to the same colour, which is how categories end up all blue. What carries a brand colour is two other things: how it relates to the colours around it in the category, and its chroma and lightness. So reason from those. Treat all of it as direction, not science, which is why the person sees three options.

## The method

1. **Look at the category.** Take the competitors' colours from the strategy (`get_brand`). Which hues are taken? Are they loud or muted, light or dark? That is what the audience has learned to expect here. If their colours are "unknown", close and apart mean nothing yet: look them up if you can search the web, or ask the person, and record them with `set_strategy` before you propose. Never write a placement ("closest to the earthy palette the others use") you have not seen.
2. **Decide the position.** Fitting in borrows the category's credibility and is harder to tell apart. Standing apart is noticed and remembered and has to be earned by the values. This is the real decision of the step, so the three options are three positions (below).
3. **Map the values to chroma and lightness.** High chroma reads as energetic, bold, young; low chroma as calm, serious, refined. Light reads as open and gentle; dark as weighty, authoritative, exclusive. A "quiet, considered" brand and a "loud, playful" brand can share a hue and look nothing alike.
4. **Choose the hue last**, mostly by position: a hue the category uses, a neighbour of it, or one nobody there uses. Warm hues (red, orange, yellow) come forward and feel close; cool hues (green, blue, violet) step back and feel calm. That is as far as hue meaning goes.
5. **One anchor colour.** A single hex value: the colour people will name when they describe the brand. It becomes the primary (buttons, links, focus). Dark and muted is not the safe default: it is one position among many, and three dark, muted anchors are one option shown three times. A bright consumer brand may well have a light or vivid anchor (a sunny yellow, a clear orange, a saturated pink); the server gives it dark text on buttons and says so, and links then use a darker shade. Let the values decide the lightness and chroma, and let at least one of the three options differ clearly in them. A grey, black or white has no hue, so the result is a greyscale theme.
6. **A harmony for the rest.** It decides where the other hues come from. In the interface they stay quiet (the accent is a soft tint for hover states); they show at full strength in charts and wherever the brand uses a second colour.
   - monochrome: one hue only. Quiet, focused, restrained.
   - analogous: neighbouring hues. Harmonious and soft, little tension.
   - complementary: the opposite hue. Tension and energy.
   - triadic: three hues. Lively and varied, the hardest to keep calm.
7. **A temperature for the greys.** Greys carry most of the surface: page, borders, muted text. Warm, a slight cream tint: human, crafted, paper-like. Cool, a slight blue-grey tint: precise, technical, crisp. Neutral, a faint tint of the anchor itself: the most restrained, lets the anchor speak alone.

## The three options

They differ by distance to the category, and each still has to fit the values:

- **close**: a hue the category uses, made the brand's own through chroma, lightness, harmony or greys.
- **between**: a neighbouring hue, or the category's hue pushed somewhere unusual (much darker, much more muted).
- **apart**: a hue no close competitor uses.

Call `propose_colors` with the three, each distance used once. Give each a title that names the colour in plain words ("Deep moss", not a hex code) and a reason with two parts: the values it expresses, through which chroma, lightness, harmony and greys; and where it sits relative to the competitors, by name ("the three closest are all bright blue; this stays blue but goes dark and muted").

## After the server replies

Read the reply before you show anything: for each option it gives the primary in light and dark mode and every change the server made. Tell the person about a change in a sentence, because the colour they see then differs from the hex you named. If a change took away what the option was about, propose again with an anchor that passes.

Show the preview (see `brand-presenting`); the page switches between light and dark, and both count. Ask which one, or what should change. Record the pick with `choose`. A change such as "B, but warmer greys" is a new recipe, and `choose` only records what is on the table: propose three again with the changed one among them.

Avoid: stock meanings as the reason; three options that differ only in hue; an "apart" option that sits on a competitor's colour; choosing by your own taste; hex codes without a name; hiding what the server adjusted.
