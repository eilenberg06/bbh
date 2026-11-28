<script lang="ts">
	// One capture: its live progress, then its board, with the way on into the studio above it.
	import { at } from '#lib/at.ts';
	import RunView from '#lib/components/capture/RunView.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const running = $derived(data.state === 'running');
	const usable = $derived(!!data.brand || running);
</script>

<svelte:head><title>{data.brand?.meta.name ?? 'Capturing'} · Brand capture</title></svelte:head>

{#if data.source || usable}
	<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-tile px-4 py-2.5">
		{#if data.source}
			<p class="text-[13px] text-ink-2">
				{data.brand?.meta.name ?? 'This capture'} is a source of the brand in the studio{data.source.status === 'read'
					? '.'
					: data.source.status === 'failed'
						? ', but reading it failed: read it again there.'
						: ', being read now.'}
			</p>
			<a href={at('/studio')} class="flex h-7 shrink-0 items-center rounded-[7px] bg-ink px-3 text-[12px] font-medium text-white hover:bg-[#2a2a2a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
				Open the studio
			</a>
		{:else}
			<p class="text-[13px] text-ink-2">
				{running
					? 'You can go on while the capture runs: the studio reads it as soon as it is done.'
					: `Make ${data.brand?.meta.name ?? 'this brand'} the brand you work on: it is added as a source, read from this capture, and its colours, type and logo can be adopted in the studio.`}
				{#if form?.message}<span class="mt-1 block text-ink" role="alert">{form.message}</span>{/if}
			</p>
			<form method="POST" action="?/continue" class="shrink-0">
				<button class="flex h-7 items-center rounded-[7px] bg-ink px-3 text-[12px] font-medium text-white hover:bg-[#2a2a2a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
					Continue with this brand in the studio
				</button>
			</form>
		{/if}
	</div>
{/if}

{#key data.id}
	<RunView id={data.id} url={data.url} guidelineUrl={data.guidelineUrl} initialBrand={data.brand} />
{/key}
