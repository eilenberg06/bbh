---
name: brand-logo
description: How to get to a logo for the brand with this server's drawing tools, once values, fonts, colours and the other steps are decided. Use for the logo step, before show_ideas and draw_logo, for the optional animation (show_animation_ideas, animate_logo, approve_animation) and for choose_logo.
---

# Logo

If the brand already has a logo, it is not drawn here: it comes in as a source (`add_source` with `kind` "logo", ideally an SVG) and `adopt_brand` records it (see `existing-brand`). The drawing tools are for a brand that has no logo yet.

The logo comes last because it has to fit everything already decided: it uses the palette's colours and sits next to the brand name set in the chosen heading typeface. The page places the name beside the mark, so the mark itself never contains text.

## What the drawing tools can do

Two different things draw, and the idea decides which:

- **A drawing of a real thing** (`stylised: false`). A vector drawing model draws exactly one concrete object or animal. It ignores style words ("minimal", "geometric", "flat" change nothing), cannot draw abstract concepts, and refuses requests for "a logo".
- **A stylised mark** (`stylised: true`). A designer model writes a flat geometric mark as SVG: few shapes, at most three colours, readable at 32 pixels. This is the option that looks like a typical modern logo.

So the `subject` is always one concrete thing with its colour and its pose or view, in a few words: "a dark green heron, standing, side view", "a terracotta coffee cup on a saucer, front view". No concepts ("growth", "connection"), no text, no scenes with several things, never the word "logo".

The palette reaches the two in different ways. A stylised mark is drawn in the brand's colours by the server, whatever the subject says. The drawing model knows nothing about the brand; the colour words in the subject are all it gets. So always name the colour there, in plain words that match the chosen primary or its second colour (`get_brand` shows the palette), such as "dark green".

## Ideas first

1. Think of things that stand for the brand: from the name, from what the product does, from a value's keywords turned into an object or animal (not the abstract idea itself).
2. Call `show_ideas` with three clearly different ideas, exactly one of them stylised. Each has the subject, a pitch of under ten words on why it fits, and the stylised flag.
3. Over MCP the server only notes the ideas; the person sees them when you write them in the chat. List the three with their pitch, say which one is the stylised mark and what that means, and ask which to draw. Nothing is drawn until they pick, because each drawing costs time and money.

## Drawing

Call `draw_logo` with the brand name exactly as it should be written, the subject and the idea's `stylised` value. The call waits: a reviewer looks at the drawing and has it redrawn if needed, up to three drawings, so it can take a while. The reply has the logo's number, a picture and a link to the SVG, and says what the review found.

Show it (see `brand-presenting`) and ask whether they like it. If they want a change, call `draw_logo` again with a complete new subject, not only the difference: "a dark green heron, head turned back, side view". Every call adds a new numbered logo; the earlier ones stay. If they want a different idea, go back to `show_ideas` with three new ones.

## Animation, if they want it

Offer it once the person is happy with a logo; it can be skipped.

1. `show_animation_ideas` for that logo number with three clearly different motions, A to C, each a few words ("the heron lowers its head and looks up") and a pitch. Subtle suits a logo. As with the ideas, write them in the chat.
2. The person picks one or several, or adds their own, which gets the next letter. `animate_logo` builds all chosen options in one call.
3. To change an option that is built, call `animate_logo` with its letter and only the change ("slower"); the rest of that animation is kept.
4. `approve_animation` marks the one they pick as final.

## Recording it

When the person has said which logo is the one, call `choose_logo` with its number. The brand page and the logo exports then show that logo, and the animation approved for it is exported with it. On the fresh way that is the last decision; the "Next:" line then points to the brand page, the exports and the review before the sign-off.

Avoid: drawing all three ideas "to compare"; style words in a subject for the drawing model; putting the name or letters into the subject; calling `choose_logo` because a drawing came back clean rather than because the person chose it.
