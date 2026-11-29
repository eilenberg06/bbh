<script lang="ts">
	import { goto } from '$app/navigation';
	import { at } from '#lib/at.ts';

	let url = $state('');
	let guide = $state('');
	let busy = $state(false);
	let err = $state<string | null>(null);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		err = null;
		try {
			const res = await fetch(at('/capture/api'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, guidelineUrl: guide }) });
			const j = await res.json();
			if (!res.ok) throw new Error(j.error || 'Something went wrong');
			await goto(at(`/capture/${j.id}`));
		} catch (e) {
			err = (e as Error).message;
			busy = false;
		}
	}
</script>

<form onsubmit={submit} class="mt-8 space-y-3">
	{@render field('Website', undefined, 'telli.com', true)}
	{@render field('Brand guidelines', 'optional', 'brand.telli.com', false)}
	<button
		type="submit"
		disabled={busy || !url.trim()}
		class="mt-2 h-11 w-full rounded-[10px] bg-ink text-[14px] font-medium tracking-[-0.005em] text-on-ink transition-[background,opacity] duration-150 hover:opacity-90 disabled:opacity-40"
	>
		{busy ? 'Starting…' : 'Capture brand'}
	</button>
	{#if err}<p class="text-[13px] text-ink-2">{err}</p>{/if}
	<p class="label pt-1">Takes about a minute. Reads the homepage, up to five inner pages, and every page of the guidelines.</p>
</form>

{#snippet field(label: string, hint: string | undefined, placeholder: string, main: boolean)}
	<label class="block">
		<span class="mb-1.5 flex justify-between text-[12px] font-medium text-ink-2">
			{label}
			{#if hint}<span class="font-normal text-faint">{hint}</span>{/if}
		</span>
		{#if main}
			<!-- svelte-ignore a11y_autofocus -->
			<input type="text" inputmode="url" autocomplete="off" spellcheck={false} autofocus required bind:value={url} {placeholder} class="hairline h-11 w-full rounded-[10px] bg-tile px-3.5 text-[14px] text-ink outline-none transition-shadow duration-150 placeholder:text-faint focus:shadow-[inset_0_0_0_1px_var(--ink)]" />
		{:else}
			<input type="text" inputmode="url" autocomplete="off" spellcheck={false} bind:value={guide} {placeholder} class="hairline h-11 w-full rounded-[10px] bg-tile px-3.5 text-[14px] text-ink outline-none transition-shadow duration-150 placeholder:text-faint focus:shadow-[inset_0_0_0_1px_var(--ink)]" />
		{/if}
	</label>
{/snippet}
