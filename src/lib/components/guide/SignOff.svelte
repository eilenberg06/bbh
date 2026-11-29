<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import BadgeCheck from '@lucide/svelte/icons/badge-check';
	import { at } from '#lib/at.ts';
	import type { Finding } from '#lib/audit.ts';
	import { needLine, waitingOptions } from '#lib/components/studio/shell/frame.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { readyToSignOff, workLeft } from '#lib/gates.ts';
	import { VIEW_NAMES } from '#lib/studio.ts';
	import type { Guide } from './guide.svelte.ts';
	import ChoiceTile from './ChoiceTile.svelte';
	import Question from './Question.svelte';

	/**
	 * The sign-off: a person confirms the whole design system (`publish_brand`, called exactly as
	 * the studio's Finish panel calls it). What stays open if they sign now is listed, each a line;
	 * new options nobody picked are asked about first. The answer is one large tile; what stays open
 * waits behind a disclosure. While something still holds the sign-off, the
	 * screen says what, in the person's words, with the way to the studio.
	 */
	let { guide, leftOpen }: { guide: Guide; leftOpen: Finding[] } = $props();

	const studio = $derived(guide.studio);
	const draft = $derived(studio.state.draft);
	const ready = $derived(readyToSignOff(studio.state.gates));
	/** What each gate still lacks, each line once. */
	const missing = $derived([...new Set(studio.state.gates.flatMap((gate) => workLeft(gate)))].map(needLine));
	const pending = $derived(waitingOptions(draft));
	const busy = $derived(studio.isBusy('publish_brand'));
	let asking = $state(false);

	async function signOff() {
		asking = false;
		const result = await guide.answer(() => studio.act('publish_brand'));
		if (result) studio.notice = null;
	}
</script>

<div class="grid gap-6">
	{#if !draft}
		<Question title="There is nothing to sign off yet" />
	{:else if ready}
		<Question
			eyebrow="Sign-off"
			title="Sign off {draft.name}?"
			why="You confirm the whole design system. The brand kit becomes public, and the server for building with it is out of draft."
		/>

		<div class="grid md:max-w-xl" data-rise style:--rise="1">
			<ChoiceTile
				kind="button"
				emphasis
				icon={BadgeCheck}
				title={busy ? 'Signing off…' : 'Sign off the design system'}
				line={leftOpen.length ? `${leftOpen.length === 1 ? 'One remark stays' : `${leftOpen.length} remarks stay`} open in the studio’s review; none holds the sign-off.` : 'Everything is settled.'}
				busy={busy}
				disabled={busy || asking}
				selected={asking}
				onclick={() => (pending.length ? (asking = true) : signOff())}
			/>
		</div>

		{#if asking}
			<div class="flex max-w-3xl flex-wrap items-center gap-3" role="alert">
				<p class="basis-full text-sm">
					New options are on the table for {pending.map((entry) => VIEW_NAMES[entry.step].toLowerCase()).join(' and ')} and none is picked. Sign off with the decision{pending.length === 1 ? '' : 's'} from before?
				</p>
				<Button size="lg" disabled={busy} onclick={signOff}><BadgeCheck aria-hidden="true" />Sign off as it is</Button>
				<Button variant="ghost" onclick={() => (asking = false)}>Not yet</Button>
			</div>
		{/if}

		<div class="flex flex-wrap items-center gap-x-4 gap-y-3" data-rise style:--rise="2">
			<Button variant="ghost" href={at('/kit')}>Look at the kit first<ArrowRight aria-hidden="true" /></Button>
		</div>

		{#if leftOpen.length}
			<details class="max-w-3xl" data-rise style:--rise="3">
				<summary class="w-fit cursor-pointer rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring">What stays open ({leftOpen.length})</summary>
				<ul class="mt-3 grid gap-1.5">
					{#each leftOpen as finding (finding.id)}
						<li class="flex gap-2 text-sm">
							<span class="mt-2 size-1.5 shrink-0 rounded-full bg-muted-foreground" aria-hidden="true"></span>
							<span class="min-w-0 break-words">{needLine(finding.title)}</span>
						</li>
					{/each}
				</ul>
			</details>
		{/if}
	{:else}
		<Question eyebrow="Sign-off" title="{draft.name} is nearly there" why="The sign-off opens once nothing else is missing." />
		<div class="grid md:max-w-xl" data-rise style:--rise="1">
			<ChoiceTile kind="link" href={at('/studio?view=finish')} icon={ArrowRight} title="See what is missing in the studio" line={missing.length ? `${missing.length === 1 ? 'One thing is' : `${missing.length} things are`} still missing.` : 'Something is still missing.'} />
		</div>
		{#if missing.length}
			<section class="grid max-w-3xl gap-2" aria-labelledby="guide-missing" data-rise style:--rise="2">
				<h2 id="guide-missing" class="eyebrow text-muted-foreground">Still missing</h2>
				<ul class="grid gap-1.5">
					{#each missing.slice(0, 8) as line, index (index)}
						<li class="flex gap-2 text-sm">
							<span class="mt-2 size-1.5 shrink-0 rounded-full bg-muted-foreground" aria-hidden="true"></span>
							<span class="min-w-0 break-words">{line}</span>
						</li>
					{/each}
					{#if missing.length > 8}<li class="text-sm text-muted-foreground">and {missing.length - 8} more</li>{/if}
				</ul>
			</section>
		{/if}
	{/if}
</div>
