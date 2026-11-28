<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import type { Draft, Voice } from '#lib/brand.ts';
	import { copyOf } from '#lib/components/brand/kit.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { suggest } from './suggest.ts';
	import { FIELD } from './field.ts';

	/**
	 * Writing the voice by hand: three to five traits, each a rule a writer can follow, and the
	 * same three lines every voice is asked for. It starts from what is there: the decision, a
	 * reading of the brand's copy on the table, or else the brand's own words. What is sent
	 * becomes the decision.
	 */
	let { studio, draft, ondone }: { studio: Studio; draft: Draft; ondone?: () => void } = $props();

	// svelte-ignore state_referenced_locally
	const start: Voice | undefined = draft.chosen.voice ?? draft.options.voice?.[0]?.value;
	// svelte-ignore state_referenced_locally
	const copy = copyOf(draft);

	let title = $state('');
	let traits = $state(
		start?.traits.map((entry) => ({ ...entry })) ?? [
			{ trait: '', description: '' },
			{ trait: '', description: '' },
			{ trait: '', description: '' }
		]
	);
	let headline = $state(start?.samples.headline ?? copy.headline);
	let body = $state(start?.samples.body ?? copy.body);
	let button = $state(start?.samples.button ?? copy.button);
	let sending = $state(false);
	const uid = $props.id();

	const filled = $derived(traits.filter((entry) => entry.trait.trim()));
	const problem = $derived.by(() => {
		if (filled.length < 3) return `Name at least three traits (${filled.length} so far).`;
		if (filled.length > 5) return 'Five traits at most.';
		const bare = filled.find((entry) => !entry.description.trim());
		if (bare) return `Say what "${bare.trait.trim()}" means in practice.`;
		if (!headline.trim() || !body.trim() || !button.trim()) return 'Write all three lines: a headline, a paragraph and a button.';
		return undefined;
	});

	async function send(event: SubmitEvent) {
		event.preventDefault();
		if (problem) return;
		sending = true;
		try {
			const done = await suggest(studio, {
				step: 'voice',
				title,
				written: { traits: filled, samples: { headline, body, button } }
			});
			if (done) ondone?.();
		} finally {
			sending = false;
		}
	}
</script>

<form class="grid gap-5" onsubmit={send} aria-describedby="{uid}-problem">
	<div class="grid gap-1.5 sm:max-w-sm">
		<Label for="{uid}-title">Name for this voice</Label>
		<Input id="{uid}-title" bind:value={title} placeholder="Our own voice" />
	</div>

	<fieldset class="grid gap-3">
		<legend class="eyebrow mb-2 text-muted-foreground">Traits, three to five</legend>
		{#each traits as entry, i (i)}
			<div class="grid gap-2 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto] sm:items-start">
				<Input bind:value={entry.trait} aria-label="Trait {i + 1}" placeholder="Direct" />
				<Input bind:value={entry.description} aria-label="What trait {i + 1} means in practice" placeholder="Says the point first, in short sentences." />
				<Button
					variant="ghost"
					size="icon"
					aria-label="Remove trait {i + 1}"
					disabled={traits.length <= 3}
					onclick={() => (traits = traits.filter((_, at) => at !== i))}><X aria-hidden="true" /></Button
				>
			</div>
		{/each}
		{#if traits.length < 5}
			<div>
				<Button variant="outline" size="sm" onclick={() => traits.push({ trait: '', description: '' })}><Plus aria-hidden="true" />Add a trait</Button>
			</div>
		{/if}
	</fieldset>

	<fieldset class="grid gap-3">
		<legend class="eyebrow mb-2 text-muted-foreground">The same three lines every voice writes</legend>
		<div class="grid gap-1.5">
			<Label for="{uid}-headline">Headline for the landing page</Label>
			<Input id="{uid}-headline" bind:value={headline} />
		</div>
		<div class="grid gap-1.5">
			<Label for="{uid}-body">Two or three sentences after it</Label>
			<textarea id="{uid}-body" class={FIELD} rows="3" bind:value={body}></textarea>
		</div>
		<div class="grid gap-1.5 sm:max-w-xs">
			<Label for="{uid}-button">The main button</Label>
			<Input id="{uid}-button" bind:value={button} />
		</div>
	</fieldset>

	<div class="flex flex-wrap items-center gap-3">
		<Button type="submit" disabled={Boolean(problem) || sending}>
			{#if sending}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Recording…{:else}Use this voice{/if}
		</Button>
		<p id="{uid}-problem" class="text-sm text-muted-foreground" aria-live="polite">
			{problem ?? 'What you write here becomes the decision.'}
		</p>
	</div>
</form>
