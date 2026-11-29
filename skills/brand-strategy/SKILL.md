---
name: brand-strategy
description: How to start a brand for a fresh idea with this server and work out its strategy and values, and how to fill the strategy and values of an existing brand where its material leaves gaps. Use at the beginning of a fresh brand (start_brand), while filling the strategy with set_strategy, and for the values table with propose_values and set_values.
---

# Start, strategy and values

Everything later is argued from what is recorded here: fonts, colours and form are chosen from the values' keywords, and the colours from the competitors. Vague input here gives arbitrary design later. Talk to the person in their language.

For a brand that already exists, skip the start: the brand comes from `adopt_brand` (see `existing-brand`), and sections 2 and 3 below are how to fill what its material does not answer. There the material is the brand's own, so write the strategy as the brand is, in its own terms, and quote it where it says something well.

## 1. Start (fresh idea)

1. Call `get_brand`. The server keeps one brand. If one is in progress, tell the person its name and ask whether to continue with it or discard it. Discarding it is for good, so it is the person's own act: `start_brand` with `replace` answers with the address of the start page, where they start over themselves. Give it to them, wait until they say it is done, then `get_brand` shows the new start.
2. In one message, ask what the idea is and whether they have anything already: notes, a pitch, a strategy paper, a deck or PDF, images such as a moodboard or screenshots of brands they like.
3. Read all of it before asking anything else. On this way the server never sees the files, only what you pass as text, so read them yourself (files on disk in Claude Code, uploads in Claude). For images, note what they show: colours, typefaces, mood, and what the brands they like have in common.
4. Call `start_brand` with the name, the language the brand speaks to its customers when it is not English (`language`, a tag such as `de`), the idea in your own words, and a summary of the material that keeps the facts and wording that matter for a brand: audience, competitors, claims, tone, colours or names already in use. If there is no name yet, agree on a working name; it can change.

## 2. Strategy

Seven sections, recorded with `set_strategy`. It takes any subset, so record as you go.

| Section | What a good answer has |
|---|---|
| purpose | Why this should exist beyond making money: the change it wants for its people |
| mission | What it does, for whom, and how, today |
| vision | What is different in the world if it succeeds |
| audience | One core group, their situation and what frustrates them. Not "everyone from 18 to 65" |
| positioning | For [audience] who [need], [name] is the [category] that [difference], unlike [alternative] |
| competitors | The two to five closest alternatives: name, their main colours, how they come across |
| personality | Three to five adjectives for the brand as a person |

How to get there:

- First fill every section the material and the conversation already answer, record them, and show the person what you understood in a few lines so they can correct it. Do not ask for anything the material answers.
- Then close the gaps one question at a time. Where the person is unsure, which is common for vision and positioning, offer two or three formulations to react to; correcting a draft is easier than writing from nothing.
- Competitors matter more than they seem: the colour step places the brand close to or apart from their colours. If the person names competitors without colours, look them up if you can search the web, or ask. Write "unknown" rather than guessing. If they say there are no competitors, record what people use instead today.
- Write each section as one or two plain sentences that could only be about this brand. If a sentence would fit any company in the category, it is not done.

## 3. Values

A table of value, what it means, and keywords. Example row:

| Value | What it means | Keywords |
|---|---|---|
| Premium | The brand signals quality through restraint, in the register of founders who already know the genre. Not built for the masses who consume it. | Selective, refined, understated, considered |

1. Derive eight to ten candidates from the strategy, mainly from positioning, audience and personality, and put them on the table with `propose_values`. Offer more than will be kept, and include candidates that pull in different directions (say, "Playful" next to "Exacting"), so that picking is a real decision about what the brand is.
2. Show the table. The person picks five or six, rewords them, or adds their own.
3. If the person named five or six of the candidates as they stand, that is their approval. If anything was reworded, merged or added, read the final list back and ask for approval first. Only then call `set_values`. This is the first sign-off; changing the values later puts every decision after it in question.

What makes a value usable:

- **It excludes something.** Test: could a serious competitor stand for the opposite? "Quality", "Innovation" and "Trust" fail, because nobody stands for the opposite. "Premium, not for the masses" passes.
- **The meaning says how it shows in this brand**, and ideally what the brand gives up for it. Not a dictionary definition.
- **The keywords have a look or a tone.** Three to five adjectives that a typeface, a colour or a sentence can be: "understated", "warm", "precise", "loud". Words like "customer-centric" give the later steps nothing to work with.
- **The set covers different sides of the brand** (how it looks, how it speaks, how it treats people) and does not say the same thing five times.

Avoid: asking all seven sections as a questionnaire; values every company claims; recording values the person has not approved; moving on to fonts while the person is still unsure about the values.
