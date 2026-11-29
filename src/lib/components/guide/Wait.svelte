<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { elapsedText } from '#lib/components/studio/shell/frame.ts';
	import SourceList from '#lib/components/studio/sources/SourceList.svelte';
	import type { Guide } from './guide.svelte.ts';
	import Question from './Question.svelte';

	/**
	 * Work that runs by itself: the screen says which, in the person's words, with the seconds
	 * counting, and gives way to the next screen as soon as the state changes. While the material is
	 * read, each source is listed with how far it is.
	 */
	let { guide, what }: { guide: Guide; what: 'reading' | 'adopting' | 'writing' | 'drawing' } = $props();

	const WORDS = {
		reading: { title: 'Reading the material', why: 'Each source is opened and read. A website takes a minute or two; files are quicker.' },
		adopting: { title: 'Turning the material into the brand', why: 'Colours, type, shape, voice and the logo are read from what was collected. This takes up to a minute.' },
		writing: { title: 'Putting options on the table', why: 'They are worked out from what the brand has said about itself so far.' },
		drawing: { title: 'Drawing the logo', why: 'The drawing is made, checked, and redrawn if it needs it. That takes seconds to a few minutes.' }
	} as const;

	let seconds = $state('');
	$effect(() => {
		const since = Date.now();
		const timer = setInterval(() => (seconds = elapsedText((Date.now() - since) / 1000)), 1000);
		return () => clearInterval(timer);
	});
</script>

<div class="grid gap-8">
	<Question {...WORDS[what]} />
	<p class="flex items-center gap-3 text-sm text-muted-foreground" role="status">
		<LoaderCircle class="size-5 shrink-0 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
		<span>At work{seconds ? ` · ${seconds}` : ''}</span>
	</p>
	{#if what === 'reading'}
		<SourceList studio={guide.studio} heading="The material" limit={6} />
	{/if}
</div>
