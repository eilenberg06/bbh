---
name: brand-colors
description: The method for deriving three colour palettes for a brand from its values and its competitors' colours. Use for the colours step, before calling propose_colors. You choose an anchor colour, a harmony and a neutral temperature per option; the server computes the shadcn/ui tokens for light and dark and checks contrast.
---

# Colours

You make a few decisions per option; the server does the arithmetic. From an anchor colour, a harmony and a neutral temperature it computes the full shadcn/ui token set (background, foreground, primary, secondary, muted, accent, destructive, border, ring, chart colours) for light and dark, checks the text contrast against WCAG AA, and shifts lightness where a pair fails. Its reply says what it adjusted.

## Why not "blue means trust"

Tables that assign a meaning to each hue are weakly supported, and they send every brand in a category to the same colour, which is how categories end up all blue. What carries a brand colour is two other things: how it relates to the colours around it in the category, and its chroma and lightness. So reason from those. Treat all of it as direction, not science, which is why the person sees three options.

## The method

1. **Look at the category.** Take the competitors' colours from the strategy (`get_brand`). Which hues are taken? Are they loud or muted, light or dark? That is what the audience has learned to expect here.
2. **Decide the position.** Fitting in borrows the category's credibility and is harder to tell apart. Standing apart is noticed and remembered and has to be earned by the values. This is the real decision of the step, so the three options are three positions (below).
3. **Map the values to chroma and lightness.** High chroma reads as energetic, bold, young; low chroma as calm, serious, refined. Light reads as open and gentle; dark as weighty, authoritative, exclusive. A "quiet, considered" brand and a "loud, playful" brand can share a hue and look nothing alike.
4. **Choose the hue last**, mostly by position: a hue the category uses, a neighbour of it, or one nobody there uses. Warm hues (red, orange, yellow) come forward and feel close; cool hues (green, blue, violet) step back and feel calm. That is as far as hue meaning goes.
5. **One anchor colour.** A single hex value: the colour people will name when they describe the brand. It becomes the primary. A mid-lightness anchor survives the contrast check unchanged; a very light or very dark one is more likely to be shifted.
6. **A harmony for the rest.**
   - monochrome: one hue only. Quiet, focused, restrained.
   - analogous: neighbouring hues. Harmonious and soft, little tension.
   - complementary: an accent from the opposite side. Tension and energy; calls to action stand out.
   - triadic: three hues. Lively and varied, the hardest to keep calm.
7. **A neutral temperature.** Greys carry most of the surface. Warm: human, crafted, soft. Neutral: objective, lets the anchor speak alone. Cool: precise, technical, clean.

## The three options

They differ by distance to the category, and each still has to fit the values:

- **close**: a hue the category uses, made the brand's own through chroma, lightness, harmony or neutrals.
- **between**: a neighbouring hue, or the category's hue pushed somewhere unusual (much darker, much more muted).
- **apart**: a hue no close competitor uses.

Call `propose_colors` with the three. Give each a title that names the colour in plain words ("Deep moss", not a hex code) and a reason with two parts: the values it expresses, through which chroma, lightness, harmony and neutrals; and where it sits relative to the competitors, by name ("the three closest are all bright blue; this stays blue but goes dark and muted").

## After the server replies

Look at the preview image yourself before you show it. If the reply lists adjustments, tell the person in a sentence, because the colour they see may differ from the hex you named. If an adjustment took away what the option was about (a soft pastel that became a mid-tone), propose that option again with an anchor that passes.

Show the preview (see `brand-presenting`), light and dark. Ask which one, or what should change. Record the pick with `choose`. A change such as "B, but warmer greys" is a new recipe: propose again with it among the three, or pass the change to `choose` if the tool accepts it.

Avoid: stock meanings as the reason; three options that differ only in hue; an "apart" option that sits on a competitor's colour; choosing by your own taste; hex codes without a name; hiding what the server adjusted.
