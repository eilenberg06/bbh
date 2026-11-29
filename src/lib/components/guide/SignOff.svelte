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
	import Question from './Question.svelte';

	/**
	 * The sign-off: a person confirms the whole design system (`publish_brand`, called exactly as
	 * the studio's Finish panel calls it). What stays open if they sign now is listed, each a line;
	 * new options nobody picked are asked about first. While something still holds the sign-off, the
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
		const result = await studio.act('publish_brand');
		if (result) studio.notice = null;
	}
</script>

<div class="grid gap-8">
	{#if !draft}
		<Question title="There is nothing to sign off yet" />
	{:else if ready}
		<Question
			eyebrow="Sign-off"
			title="Sign off {draft.name}?"
			why="You confirm the whole design system. The brand kit becomes public, and the server for building with it is out of draft."
		/>

		{#if leftOpen.length}
			<section class="grid gap-2" aria-labelledby="guide-left-open">
				<h2 id="guide-left-open" class="eyebrow text-muted-foreground">Stays open if you sign now</h2>
				<ul class="grid gap-1.5">
					{#each leftOpen as finding (finding.id)}
						<li class="flex gap-2 text-sm">
							<span class="mt-2 size-1.5 shrink-0 rounded-full bg-muted-foreground" aria-hidden="true"></span>
							<span class="min-w-0 break-words">{needLine(finding.title)}</span>
						</li>
					{/each}
				</ul>
				<p class="text-sm text-muted-foreground">None of it holds the sign-off. It stays in the studio’s review.</p>
			</section>
		{/if}

		<div class="flex flex-wrap items-center gap-3">
			{#if asking}
				<p class="basis-full text-sm" role="alert">
					New options are on the table for {pending.map((entry) => VIEW_NAMES[entry.step].toLowerCase()).join(' and ')} and none is picked. Sign off with the decision{pending.length ===
					1
						? ''
						: 's'} from before?
				</p>
				<Button size="lg" disabled={busy} onclick={signOff}><BadgeCheck aria-hidden="true" />Sign off as it is</Button>
				<Button variant="ghost" onclick={() => (asking = false)}>Not yet</Button>
			{:else}
				<Button size="lg" disabled={busy} onclick={() => (pending.length ? (asking = true) : signOff())} class="max-sm:w-full">
					<BadgeCheck aria-hidden="true" />{busy ? 'Signing off…' : 'Sign off the design system'}
				</Button>
				<Button variant="ghost" href={at('/kit')}>Look at the kit first<ArrowRight aria-hidden="true" /></Button>
			{/if}
		</div>
	{:else}
		<Question eyebrow="Sign-off" title="{draft.name} is nearly there" why="The sign-off opens once nothing else is missing." />
		{#if missing.length}
			<section class="grid gap-2" aria-labelledby="guide-missing">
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
		<div><Button size="lg" href={at('/studio?view=finish')} class="max-sm:w-full">See it in the studio<ArrowRight aria-hidden="true" /></Button></div>
	{/if}
</div>
