---
name: brand-review
description: How to go through what is missing, unclear or wrong in a brand with the person, using review_brand, apply_fix, accept_finding and reopen_finding, how to tell them where they stand with get_gates, and when to sign it off with publish_brand. Use after adopt_brand, whenever the person asks what is left, and before the sign-off, on either way in.
---

# Review, gates and sign-off

The audit reads the brand and its sources fresh every time and says what is missing, unclear or wrong, each finding with what was seen, where, and the ways out. It is a list of questions for the person, not a list of defects for you to clear. Most findings are about their brand's identity: which of two reds is theirs, whether a typeface they cannot license may be replaced, whether a grey that fails contrast on their site may change. Those are theirs to answer, and a brand they did not decide on is one they will not use.

## Reading the review

`review_brand` starts with how many findings are open and how complete the brand is, then goes gate by gate in order: each gate with whether it is passed, being worked on or not reached yet and what it still needs, and under it its findings. Each finding has:

- its **id** (`step-open:fonts`), which `apply_fix`, `accept_finding` and `reopen_finding` take exactly as written;
- its **severity**: blocking (the design system is not complete without it), worth fixing, or a remark;
- its **kind**: missing (nothing is there), unclear (something is there, but the brand does not say which), wrong (it is there and does not work);
- what was seen, in numbers where there are any, and **Seen in**: the pages, files and places it comes from;
- the **Fix**, naming the tool that carries it out;
- up to three **ways out**, A, B, C, each saying what it would do, with colours where they help, and either which tool `apply_fix` runs for it or that it is advice only.

The answer can be long. To keep it in hand, filter: `severity` "blocker" for what stands in the way, `area` for one part of the brand (sources, strategy, values, fonts, colors, roundness, surface, motion, voice, imagery, logo, assets). Findings the person accepted are only named at the end; `include_accepted` lists them in full.

Never show the person the raw list. Read it, then take the findings to them one at a time.

A filter is for reading, not for skipping: after the blockers, the findings that are worth fixing and the remarks still come to the person. They do not hold up the sign-off, but they are questions about their brand all the same, so they are not a footnote of "optional notes" at the end.

## One finding, one question

Go in the order the review gives: gate by gate, and within a gate the most serious first. For each finding, in one message:

1. **What was seen, with the evidence.** Plain words and the real values: "Your guideline names the red #B4472B; the site's buttons use #C0502F. They are close but not the same." Show what can be shown (`brand-presenting`): the swatches, the page, the logo on dark.
2. **Why it matters for them.** What happens if it stays: the text on the buttons cannot be read in bright light; two reds in the kit mean two reds in everything built from it.
3. **The ways out, laid out.** Each alternative with its letter, what it would change and what it gives up. If keeping it as it is would be reasonable, say that this is a way out too. If none fits, they can say what they want instead.
4. **Your leaning, if you have one**, as an opinion with its reason.
5. **One question:** which one?

Then wait. The person's answer decides what happens:

- **They pick a way out with a tool call:** `apply_fix` with the finding's id and the label. Read the reply before you go on: what the tool said, whether the finding is resolved, findings that are new because of the change, and gates that are now passed. Tell them in a sentence; new findings are the next questions.
- **They pick advice:** an alternative that is advice only is carried out with the tool the fix names (proposing three options for a step, writing a strategy section). Do that; `apply_fix` refuses it and says so.
- **They want something else:** do it with the tools directly (propose again with their idea among the options, record what they said), then look at the review again.
- **They keep it as it is:** `accept_finding` with its id and `confirmed: true`, which stands for their word in this conversation about this finding. From then on it blocks nothing and is listed as accepted.

**Never accept a finding on the person's behalf.** Call `accept_finding` only after they have seen the finding and said it stays: not because it is a remark, not because it is quick, not to get a gate passed, and not because you think it does not matter. Accepting is the person signing off. If they change their mind, `reopen_finding` takes it back.

**Never apply a way out silently,** even an obvious one. A contrast repair changes the colour their customers know; ask first.

Remarks of little weight may be gathered: list them in one message and ask whether to keep them as they are or look at one. Accept only the ones they agree to keep, each by its id.

**Readings that were not certain** (`captured-unsure:<area>`) are the first questions on an existing brand: show what was read for that area and where, ask whether it is right, and accept the finding once they say it is. Until then, what was read is your guess about their brand, not their decision.

## What the kinds ask of you

- **Unclear, because the material disagrees with itself** (a guideline against the site, two spellings of the name, two blues a hair apart): lay out each side with where it was seen, and ask which is the brand. The server leans to the guideline; the person knows which one is current. Do not settle it yourself.
- **Unclear, because a reading was not certain:** show what was read and ask whether it is right. If it is, accept the finding; if not, record what is right or propose again.
- **Missing, because a step is not decided yet:** that is the step itself, not a fault. Say "next we choose the typefaces" and follow that step's guide; the finding resolves when the step is decided.
- **Wrong:** explain what does not work and for whom, with the numbers, and show the alternatives side by side with what they have now.

The ids stay the same as long as the cause is the same, so a finding can be picked up again later. If a call says a finding is no longer there, call `review_brand` again instead of guessing ids.

## The gates

`get_gates` says where the brand stands: every gate in order, whether it is passed, and what it still needs, with how complete the brand is in percent. A gate can only be passed once the one before it is. The gates are defined by the server and may change, so name them and count them only as the reply does, never from memory or from this guide. When a gate is passed, tell the person in a sentence and say what the next one is about; that is the sense of progress a long piece of work needs.

## Sign-off

The sign-off comes last: the person looks at the whole design system and confirms it. When `get_gates` says everything is ready for it and every open finding has been in front of the person, show them the brand page or the kit, say how many findings they chose to leave open, and ask whether they confirm it as it is; never sign off because it became possible. You never sign off yourself: it makes the brand public in the person's name, so they do it in the studio. `publish_brand` answers with what is still missing, gate by gate (the work left, not an error to apologise for), or, once nothing is, with the address of the studio's Finish view, where the person signs off themselves. Give them that address, wait until they say they have done it, then `get_gates` (or `get_brand`) shows it signed off. Once it is, the kit is public; `export_brand` gives the addresses of the brand kit and the downloads, and the team page the server for building; show them as `brand-presenting` describes.

Changes after the sign-off are fine; the review then says whether anything is open again. `unpublish_brand` takes the sign-off back and makes it a draft again, only when the person asks for that.

Avoid: pasting the review into the chat; fixing findings in a batch; recording a way out the person did not pick; accepting findings to get to the end; naming or counting the gates from memory; signing off without the person's confirmation.
