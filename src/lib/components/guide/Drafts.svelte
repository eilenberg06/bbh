<script lang="ts" generics="T extends SectionValue">
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import { tick } from 'svelte';
	import ThreeDrafts from '#lib/components/studio/foundation/ThreeDrafts.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Answer, SectionValue } from './answer.svelte.ts';

	/**
	 * "Write three for me" on a strategy screen, where the server has a model: the button, and once
	 * pressed the three drafts in its place. "Use this" saves the draft and moves on; "Edit first"
	 * puts it into the editor, which then takes the keyboard.
	 */
	let { answer, label, editorId, lang }: { answer: Answer<T>; label: string; editorId: string; lang?: string } = $props();

	const drafting = $derived(answer.drafting);

	async function toEditor() {
		await tick();
		document.getElementById(editorId)?.focus();
	}
</script>

{#if drafting.open}
	<ThreeDrafts
		drafts={drafting.drafts}
		{label}
		writing={drafting.writing}
		problem={drafting.problem}
		busy={answer.saving}
		{lang}
		onuse={(draft) => answer.take(draft, false)}
		onedit={async (draft) => {
			await answer.take(draft, true);
			await toEditor();
		}}
		onothers={() => drafting.others()}
		onclose={() => {
			drafting.close();
			void toEditor();
		}}
	/>
{:else}
	<div><Button variant="outline" onclick={() => drafting.start()}><Sparkles aria-hidden="true" />Write three for me</Button></div>
{/if}
