<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { goto } from '$app/navigation';
	import { at } from '#lib/at.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { sentences } from '#lib/components/studio/sources/describe.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';

	/**
	 * The fresh way in: a name and the idea in a few sentences, which is all `start_brand` needs.
	 * A brand in progress is only replaced after the person ticks that it may be discarded, by
	 * name, as the tool asks; then the guide opens at the first question.
	 */
	let { studio, known = '' }: { studio: Studio; known?: string } = $props();

	// The name the brand already goes by is filled in, so it is not asked for twice; a brand in progress is replaced under a new one.
	// svelte-ignore state_referenced_locally
	let name = $state(studio.state.draft?.name ? '' : known);
	let idea = $state('');
	let discard = $state(false);
	let problem = $state('');

	const existing = $derived(studio.state.draft?.name);
	const count = $derived(sentences(idea));
	const starting = $derived(studio.isBusy('start_brand'));
	const ready = $derived(Boolean(name.trim() && idea.trim()) && (!existing || discard));

	async function start(event: SubmitEvent) {
		event.preventDefault();
		problem = '';
		if (!name.trim()) return void (problem = 'Give it a name. A working name is fine.');
		if (!idea.trim()) return void (problem = 'Describe the idea in a few sentences.');
		if (existing && !discard) return void (problem = `Tick the box to discard “${existing}” first, or continue with it above.`);
		const result = await studio.act('start_brand', { name: name.trim(), idea: idea.trim(), material: '', replace: Boolean(existing) });
		if (!result) return void (problem = studio.error ?? 'The brand could not be started.');
		await goto(at('/guide'));
	}
</script>

<form class="grid gap-4" onsubmit={start}>
	<div class="grid gap-2">
		<Label for="idea-name">Name</Label>
		<Input id="idea-name" bind:value={name} autocomplete="organization" placeholder="A working name is fine" maxlength={80} />
	</div>
	<div class="grid gap-2">
		<Label for="idea-text">The idea</Label>
		<textarea
			id="idea-text"
			bind:value={idea}
			rows="5"
			aria-describedby="idea-hint"
			class="w-full min-w-0 rounded-md border-(length:--border-width) border-input bg-background px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring md:text-sm dark:bg-input/30"
			placeholder="What it is, who it is for, and why it should exist."
		></textarea>
		<p id="idea-hint" class="flex justify-between gap-3 text-xs text-muted-foreground">
			<span>Two to four sentences are enough. The studio asks for the rest.</span>
			<span class="shrink-0 tabular-nums" aria-live="polite">{count ? `${count} sentence${count === 1 ? '' : 's'}` : ''}</span>
		</p>
	</div>

	{#if existing}
		<label class="flex items-start gap-2 rounded-md border-(length:--border-width) border-destructive/30 bg-destructive/5 p-3 text-sm">
			<input type="checkbox" bind:checked={discard} class="mt-0.5 size-4 shrink-0 accent-primary" />
			<span>Discard “{existing}” with its decisions and logos, and start this one instead.</span>
		</label>
	{/if}

	{#if problem}<p class="text-sm text-destructive" role="alert">{problem}</p>{/if}

	<Button type="submit" size="lg" disabled={!ready || starting} class="w-full sm:w-fit">
		{#if starting}<LoaderCircle class="animate-spin motion-reduce:animate-none" />Starting…{:else}Start with the idea<ArrowRight />{/if}
	</Button>
</form>
