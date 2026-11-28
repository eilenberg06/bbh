---
name: brand-voice-imagery
description: How to write three tone-of-voice options (traits with sample lines) and three imagery-style options for a brand, from its values. Use for the voice and imagery steps, before calling propose_voice or propose_imagery.
---

# Tone of voice and imagery

Here you write the options yourself instead of picking from presets, so they are only as good as they are specific. The test for both steps: could this be handed to someone who has never heard of the brand, a copywriter or a photographer, and would they produce something recognisably this brand?

For a brand that already exists, both are read from its own material: the voice from its copy, with its own lines as the samples, and the imagery from its own pictures and films. Show the person those lines and pictures with where they come from; they recognise their brand there faster than in any description. When you write options for such a brand, write them from its real copy and offer: the same products, the same people, the words it already uses. Describe imagery from what its pictures actually show, not from what would suit it.

## Tone of voice

An option is three to five traits, each with a description, and three samples: the headline of the brand's landing page, the two or three sentences of body text that follow it, and the label of the main button.

**Traits.** Derive them from the values and the personality, turned into how the brand speaks. Say where each stops: "Direct: says the thing in the first sentence. Never curt; there is always a reason given." A trait without that limit ("friendly", "professional", "authentic") is claimed by everyone and guides no one.

**Samples.** Write them for this brand: its product, its audience, what it actually offers on that landing page. No placeholder copy, and nothing that would work for another company if the name were swapped. Write them in the language the brand will speak to its customers, which may differ from the language of this conversation.

**Three options.** Make them differ in kind. It helps to place each on a few scales: formal to casual, serious to funny, matter-of-fact to enthusiastic, respectful to irreverent. Three voices that are all "warm and clear" with different adjectives are one option. Say the same thing in all three options (the same offer, the same action behind the button), so the person compares the voice and not the content. Each option should lead with a different value, as with fonts.

Call `propose_voice` with the three, each with a title and a reason from the values. Show the preview (see `brand-presenting`): the samples are set in the chosen fonts and colours. Record the pick with `choose`. People often want a mix ("A, but less formal"): write that as a new option, samples included, and propose again.

## Imagery

An option is a two-sentence summary and three to six attributes.

**Summary.** Sentence one: what kind of image and what it shows. Sentence two: the feeling it leaves and why that fits the brand.

**Attributes.** Short and concrete enough to brief from. Cover what applies: the medium (photography, illustration, 3D, graphic shapes, type only), the subject and whether people appear, light, colour treatment and how it sits with the chosen palette, composition and space, texture, and one thing that is never shown. "Natural window light, no flash" is an attribute; "authentic" is not.

**Three options.** Make them differ in medium or approach, not in adjectives: for example documentary photography of real use, flat illustration in the palette, abstract shapes with large type. Check each against what is decided: a palette with a strong accent, a bold surface or a quiet serif all rule some styles in and others out. Say so in the reason.

Call `propose_imagery` with the three, each with a title and a reason. The server shows a description, not generated pictures, so in the chat add an example for each of what one image would be ("a baker's hands at 5 am, flour in the air, shot from the side"). Record the pick with `choose`.

Avoid: traits or attributes that are just the value names repeated; samples in a different language from the brand's; stock-photo clichés described as a style; more than five traits or six attributes, because long lists are not followed.
