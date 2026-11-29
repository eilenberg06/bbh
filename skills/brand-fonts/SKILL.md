---
name: brand-fonts
description: How to choose three font systems for a brand from this server's fixed set of thirteen, starting from the keywords of the brand values. Use for the fonts step, before calling propose_fonts.
---

# Fonts

The typeface is the first thing that gives the values a visible form, and the later steps (colour, roundness) are judged next to it. The set is fixed: thirteen systems, each a heading, a body and a mono typeface that work together, in four characters (modern, premium, friendly, bold). You choose three of them and argue for each from the values.

For a brand that already exists, its own typefaces are read from its website, its PDFs and its font files and adopted as they are, even when they are not in the set; a face that cannot be loaded is a finding with the closest systems as its ways out (see `brand-review`). Propose from the set only where the material shows no typeface, or where the person wants to change. Then lead with the system closest in character to what the brand uses (serif or sans, narrow or wide, light or heavy) and say in each reason how far it moves from it.

## How to choose

1. Call `get_presets` and read the set from the reply: each system has an id, its three typefaces, a character, mood words and a note. Work from that list, not from memory.
2. Collect the keywords of the approved values (`get_brand` has them if they are no longer in view).
3. Match keywords to mood words by sense, not by spelling: "understated" points to *minimal*, *neutral*, *calm*, *refined*; "warm" to *friendly*, *approachable*, *warm*; "confident, loud" to *bold*, *impactful*, *confident*; "crafted, cultured" to *editorial*, *sophisticated*, *classic*.
4. The values rarely point at one system; they pull in different directions, and that is where the three options come from. Let each option lead with a different value or pair of values: one that puts "Premium" first, one that puts "Approachable" first, and so on. Each must be a system you could defend as the final choice. An option added only to be rejected wastes the person's decision.
5. Make the three clearly different to the eye: normally three different characters, or at least headings of different kinds (a serif, a plain sans, a display face). Three sans systems from the same character look like one option shown three times.
6. Call `propose_fonts` with the three ids, a short title for each and the reason.

## The reason

Name the values it serves and what in the typeface does that, then say what it gives up. For example: "Fraunces has soft, slightly irregular curves, which carries 'Crafted' and 'Warm'; Space Grotesk under it keeps the text 'Clear'. It is the least 'Understated' of the three." The trade-off is what lets the person choose between three good options.

Things worth knowing when you argue:

- The heading face carries the character; the body face carries the reading. For a product with a lot of interface or long text, weigh the body face more.
- Two heading faces, Instrument Serif and Anton, come in one weight only, so headings cannot be made bolder or lighter for emphasis.
- The mono face appears in numbers, code and labels. It matters to technical brands and hardly at all to others.

## Showing and deciding

Show the preview (see `brand-presenting`): the same text set in the three systems. Ask which one, or what is missing. Record the pick with `choose`. If none fits, ask what bothers them, then propose three again; that replaces the open options.

Avoid: the same few systems for every brand (a serif with a grotesque is not the answer to everything: read the moods afresh each time, and use the whole set); recommending what is popular; typefaces outside the set for a fresh brand (if the person asks for one, say the set is fixed for now and offer the closest system; a brand's own typefaces come in with its material instead); reasons that describe the typeface without mentioning a value.
