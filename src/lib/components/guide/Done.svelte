<script lang="ts">
	import BookOpen from '@lucide/svelte/icons/book-open';
	import Download from '@lucide/svelte/icons/download';
	import PanelsTopLeft from '@lucide/svelte/icons/panels-top-left';
	import { at } from '#lib/at.ts';
	import { copyOf } from '#lib/components/brand/kit.ts';
	import type { Guide } from './guide.svelte.ts';
	import Question from './Question.svelte';

	/** The end: the brand is signed off. The ways on: its kit, the downloads, and the studio for anything else. */
	let { guide }: { guide: Guide } = $props();

	const draft = $derived(guide.studio.state.draft);
	const words = $derived.by(() => {
		if (!draft) return undefined;
		const headline = copyOf(draft).headline.trim();
		return headline && headline !== draft.name.trim() ? headline : undefined;
	});

	const WAYS = [
		{ path: '/kit', title: 'The brand kit', note: 'The whole brand as a website to share. It is public now.', icon: BookOpen },
		{ path: '/kit/downloads', title: 'Downloads', note: 'Tokens, themes, components, the logo pack and the guidelines.', icon: Download },
		{ path: '/studio?view=finish', title: 'The studio', note: 'Every decision, to look at again or change.', icon: PanelsTopLeft }
	] as const;
</script>

<div class="grid gap-8">
	<Question eyebrow="Signed off" title="{draft?.name ?? 'The brand'} is signed off" why={words} lang={undefined} />
	<div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
		{#each WAYS as way (way.path)}
			<a
				href={at(way.path)}
				class="grid min-w-0 content-start gap-2 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm transition-colors outline-none hover:border-primary hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring"
			>
				<way.icon class="size-5 text-primary" aria-hidden="true" />
				<span class="heading text-lg">{way.title}</span>
				<span class="text-sm text-muted-foreground">{way.note}</span>
			</a>
		{/each}
	</div>
</div>
