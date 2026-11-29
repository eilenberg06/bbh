<script lang="ts">
	import BookOpen from '@lucide/svelte/icons/book-open';
	import Download from '@lucide/svelte/icons/download';
	import PanelsTopLeft from '@lucide/svelte/icons/panels-top-left';
	import { at } from '#lib/at.ts';
	import { copyOf } from '#lib/components/brand/kit.ts';
	import ChoiceTile from './ChoiceTile.svelte';
	import type { Guide } from './guide.svelte.ts';
	import Question from './Question.svelte';

	/** The end: the brand is signed off. The ways on are three large tiles: its kit, the downloads, and the studio for anything else. */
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

<div class="grid gap-6">
	<Question eyebrow="Signed off" title="{draft?.name ?? 'The brand'} is signed off" />
	{#if words}<p class="heading max-w-3xl text-lg text-pretty text-muted-foreground" lang={draft?.language} data-rise style:--rise="1">{words}</p>{/if}
	<div class="grid grid-cols-1 gap-4 md:grid-cols-3">
		{#each WAYS as way, i (way.path)}
			<div class="grid" data-rise style:--rise={i + 2}>
				<ChoiceTile kind="link" href={at(way.path)} icon={way.icon} title={way.title} line={way.note} />
			</div>
		{/each}
	</div>
</div>
