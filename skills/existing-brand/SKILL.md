---
name: existing-brand
description: How to take a brand that already exists (a website, guidelines, a logo, documents, social profiles) into this server and complete it with the person. Use when the person has a brand already, for collecting its material with add_source and get_upload_link, for adopt_brand, for showing what was read with its evidence, and for filling what the material does not answer.
---

# A brand that already exists

The person has a brand: customers know its colours, its logo, how it talks. Your job is to capture it faithfully, show them what was captured so they can correct it, and complete what is missing until it is a design system others can build with. It is not your job to redesign it. Where the material is clear, the brand has already decided, and you say what you read rather than what you would prefer. Where it is unclear, the person decides, with the alternatives in front of them. Where it is silent, you work it out with them as on the fresh way, starting from what the brand already is.

The server does the reading. It opens the website and its guideline pages in a browser and measures them, reads PDFs, pictures, logos, fonts, videos and profiles, and keeps every finding with where it was seen. You decide nothing from your own impression of the brand that the material does not back.

## 1. Collect

Ask for everything at once, in one message: the website, the brand-guideline site or PDF if there is one, the logo (an SVG if they have it), the font files if the typefaces are licensed, pictures and films the brand uses, decks, the about text, social profiles. Then add each piece with `add_source`, one per call:

- **A website** with `kind` "website" and its `url`, and the guideline site in `guideline_url` if there is one: the server reads both and compares them. Reading a site takes one to three minutes, so pass `wait_seconds` 0 and look again with `list_sources` while you do other things.
- **A social profile** with `kind` "social" and its `url`. If the platform shows a wall (a login, a consent page), the reply says so; ask the person for screenshots or the bio as text instead.
- **A text** with `kind` "text", the words in `text` exactly as they stand, and a `name` that says what it is ("About us, leaflet"). Never your own summary: the voice is read from the brand's own wording, and a summary is your wording.
- **A file** (`kind` "pdf", "image", "video", "logo", "font" or "text") in `file`, with its `name`, its `type` and its contents as `base64`, up to 2 MB. Where you have a shell, read the file's bytes and encode them (`base64` on the command line); never write out a file's contents from memory or from a picture you were shown. For anything bigger, anything only on the person's computer, or any file you cannot read as bytes (an upload you see in a chat), call `get_upload_link` and give the person the address: they drop the files there themselves, and each becomes a source. When they say they are done, call `list_sources`.

`list_sources` shows each source with its status (queued, reading, read, failed), what reading found, and what was decided from it. A source that failed says why: tell the person in plain words and offer what would work instead (another file, an export from their design tool, the text pasted). `read_source_again` tries once more after the cause is gone; `remove_source` takes off material that is wrong, outdated or not theirs, and only after they agree.

## 2. Look at what was read before anything is decided

When the sources are read, look at them yourself before you say anything about the brand: `get_source` gives a source's whole extract or one part of it (summary, text, facts, colors, fonts, logos, images, videos, copy, radii, shadows, motion, notes), with the addresses of the files it names. Read the notes too; they say what the reading could not do.

Then tell the person what you found, briefly and with evidence, and ask whether anything is missing or wrong before you adopt: the name as the material writes it, the colours with where each is used and how much, the typefaces, the logo, what the texts say about who the brand is for and whom it competes with. A person can correct "your buttons are a rust red, #B4472B, on a cream page, and the text is set in DM Sans, on every page of the site" at a glance. They cannot correct "a warm, crafted look".

**When the material disagrees with itself, say so.** The guideline names one red and the site uses another; the leaflet spells the name differently from the site; a PDF sets the headings in a typeface the site never loads. Show both sides with where each was seen and ask which is the brand. The server leans to the guideline, but often the site is what customers actually see, and only the person knows which is current. Never smooth a disagreement over by picking one quietly.

## 3. Adopt

`adopt_brand` turns what was read into the brand's decisions, area by area. What the material answers clearly is decided and marked as captured, with its sources, what exactly was seen and how sure the reading is. What it answers unclearly is put on the table as options for the person to pick from. What it does not answer stays open. If no brand was started, it starts one from the name the sources give; pass `name` only if they give none.

Read the reply area by area, then show it to the person in one message: what was decided, each with the evidence (`get_brand` gives every decision with its source and its certainty); what is on the table and why it was not clear; what the material said nothing about. Everything captured is still theirs to confirm. Mark the readings that were not certain as the questions they are, and ask one question to start: is anything there wrong?

Decisions that exist are left alone when adopting again. If the person brings more material later, add it and call `adopt_brand` again; to have a decided area read again from the material, name it in `redo`, and only after the person asked for that, because it replaces what they may have confirmed.

## 4. Go through what is missing, unclear or wrong

From here `review_brand` leads the way: it lists the findings gate by gate, each with what was seen and where, and the ways out. Work through them with the person as `brand-review` describes, in the order the review gives. The order of the steps is not enforced for an existing brand, so a captured look can be confirmed before the strategy is written down; the review's order still makes sense, because later choices are argued from the strategy and the values.

What the material often leaves open, and how to close it:

- **Strategy.** Fill each section the material answers with `set_strategy`, in the brand's own terms (an about page often gives the audience, a leaflet the competitors), show the person what you wrote and where it came from, and ask for the rest one question at a time. What a good section looks like is in `brand-strategy`. Competitors need their colours; if the material names competitors without them, look them up if you can, or ask.
- **Values.** If the material states its values, the reading records them; show them with their source. If it only implies them, they come as candidates: the person approves five or six with `set_values`. For an existing brand, values describe how it already behaves, so derive candidates from what it does and says, not from what would sound good.
- **A step the material says nothing about** (no typeface could be read, no imagery to judge). Propose three as that step's guide describes, starting from what the brand already is: the first option is the closest fit to what it already has, and the reasons say how each sits next to the parts already decided. Say what they have now beside the options, so they see what each would change.
- **The logo.** The brand's own logo comes in as a source (`kind` "logo"; an SVG keeps it sharp at every size, a PNG or JPEG gets a note that a vector is needed) and `adopt_brand` records it. Draw a new one (`brand-logo`) only if the brand has none and the person wants one.

**Record what the person says, then say it.** A sentence such as "keep Field moss and Honey" or "the rust leads" is a decision: record it with the tool for it (`set_colors` for what each colour is for, `set_fonts` for typefaces they name, `set_strategy` for words, `apply_fix` or `accept_finding` for a finding) and tell them what the reply says. Never tell the person something is kept, changed or recorded unless a tool reply says so.

If the person wants to change something that was captured (they never liked their grey), that is their call and a normal one: propose three for that step as on the fresh way and record the pick with `choose`. Say what the change does to the parts decided around it.

Avoid: adopting before you have looked at what was read; describing the brand in your words instead of showing its own colours, faces and lines; deciding between two disagreeing sources yourself; a redesign nobody asked for; passing a summary as a text source; adopting again with `redo` without asking.
