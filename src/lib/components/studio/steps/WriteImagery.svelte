<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { Draft, Imagery } from '#lib/brand.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { FIELD } from './field.ts';
	import { suggest } from './suggest.ts';

	/**
	 * Writing the imagery by hand: the style in a sentence or two, concrete enough to brief a
	 * photographer, and three to six keywords. It starts from the decision or a reading on the
	 * table. What is sent becomes the decision.
	 */
	let { studio, draft, ondone }: { studio: Studio; draft: Draft; ondone?: () => void } = $props();

	// svelte-ignore state_referenced_locally
	const start: Imagery | undefined = draft.chosen.imagery ?? draft.options.imagery?.[0]?.value;

	let title = $state('');
	let summary = $state(start?.summary ?? '');
	let attributes = $state(start?.attributes.join(', ') ?? '');
	let sending = $state(false);
	const uid = $props.id();

	const words = $derived(
		attributes
			.split(/[,;\n]/)
			.map((word) => word.trim())
			.filter(Boolean)
	);
	const problem = $derived.by(() => {
		if (!summary.trim()) return 'Describe the style: medium, subject, light and mood.';
		if (words.length < 3) return `Give at least three keywords (${words.length} so far).`;
		if (words.length > 6) return `Six keywords at most (${words.length} now).`;
		return undefined;
	});

	async function send(event: SubmitEvent) {
		event.preventDefault();
		if (problem) return;
		sending = true;
		try {
			const done = await suggest(studio, { step: 'imagery', title, written: { summary, attributes: words } });
			if (done) ondone?.();
		} finally {
			sending = false;
		}
	}
</script>

<form class="grid gap-4" onsubmit={send}>
	<div class="grid gap-1.5 sm:max-w-sm">
		<Label for="{uid}-title">Name for this style</Label>
		<Input id="{uid}-title" bind:value={title} placeholder="Our own imagery" />
	</div>
	<div class="grid gap-1.5">
		<Label for="{uid}-summary">The style in a sentence or two</Label>
		<textarea
			id="{uid}-summary"
			class={FIELD}
			rows="3"
			bind:value={summary}
			placeholder="Natural-light photographs of people mid-task, shot close, with warm tones."
		></textarea>
	</div>
	<div class="grid gap-1.5">
		<Label for="{uid}-words">Keywords, separated by commas</Label>
		<Input id="{uid}-words" bind:value={attributes} placeholder="natural light, candid, close crop" />
	</div>
	<div class="flex flex-wrap items-center gap-3">
		<Button type="submit" disabled={Boolean(problem) || sending}>
			{#if sending}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Recording…{:else}Use this imagery{/if}
		</Button>
		<p class="text-sm text-muted-foreground" aria-live="polite">{problem ?? 'What you write here becomes the decision.'}</p>
	</div>
</form>
