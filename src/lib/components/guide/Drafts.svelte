<script lang="ts" generics="T extends SectionValue">
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import { tick } from 'svelte';
	import type { AnyDraft } from '#lib/components/studio/foundation/suggest.ts';
	import { elapsedText } from '#lib/components/studio/shell/frame.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { cn } from '#lib/utils.ts';
	import type { Answer, SectionValue } from './answer.svelte.ts';
	import ChoiceGroup from './ChoiceGroup.svelte';
	import ChoiceTile from './ChoiceTile.svelte';
	import NoneField from './NoneField.svelte';

	/**
	 * "Write three for me" on a strategy screen, where the server has a model: the button, and once
	 * pressed the drafts as large tiles side by side, each in the section's own shape (a text,
	 * competitor rows, personality words) under the few words that set it apart. Tapping one marks
	 * it; "Use this" saves it and moves on, "Edit first" puts it into the editor. Under them, "none
	 * of these": the person says what to change or describes another, and three new ones follow it.
	 */
	let { answer, label, editorId, lang }: { answer: Answer<T>; label: string; editorId: string; lang?: string } = $props();

	const drafting = $derived(answer.drafting);
	const options = $derived<AnyDraft[]>(drafting.drafts?.options ?? []);
	let selected = $state(-1);
	let shown: unknown = null;
	$effect(() => {
		const now = drafting.drafts;
		if (now === shown) return;
		shown = now;
		selected = -1;
	});
	const picked = $derived(options[selected]);

	let seconds = $state('');
	$effect(() => {
		if (!drafting.writing) return;
		const since = Date.now();
		const timer = setInterval(() => (seconds = elapsedText((Date.now() - since) / 1000)), 1000);
		return () => {
			clearInterval(timer);
			seconds = '';
		};
	});

	async function toEditor() {
		await tick();
		document.getElementById(editorId)?.focus();
	}

	const COLUMNS: Record<number, string> = { 1: 'md:max-w-md', 2: 'md:grid-cols-2', 3: 'md:grid-cols-3' };
</script>

{#if drafting.open}
	<section class="grid gap-4" aria-label="Drafts of the {label}" aria-busy={drafting.writing}>
		{#if drafting.writing && !options.length}
			<p class="flex items-center gap-3 text-sm text-muted-foreground" role="status">
				<LoaderCircle class="size-5 shrink-0 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
				Writing three drafts of the {label}{seconds ? ` · ${seconds}` : ''}
			</p>
		{/if}
		{#if options.length}
			<ChoiceGroup
				label="Drafts of the {label}"
				count={options.length}
				onselect={(i) => (selected = i)}
				class={cn('grid grid-cols-1 items-stretch gap-4', COLUMNS[Math.min(options.length, 3)], drafting.writing && 'pointer-events-none opacity-50')}
			>
				{#each options as draft, i (i)}
					<div class="grid min-w-0" data-rise style:--rise={i + 1}>
						<ChoiceTile
							kind="radio"
							data-index={i}
							tabindex={i === (selected >= 0 ? selected : 0) ? 0 : -1}
							selected={i === selected}
							quiet={selected >= 0 && i !== selected}
							busy={answer.saving && i === selected}
							letter={'ABC'[i]}
							title={draft.angle || `Draft ${i + 1}`}
							{lang}
							onclick={() => (selected = i)}
						>
							{#snippet visual()}
								<span class="block p-4 pe-12 text-base/relaxed text-pretty break-words" {lang}>
									{#if 'text' in draft}
										{draft.text}
									{:else if 'rows' in draft}
										<span class="grid gap-2">
											{#each draft.rows as row, index (index)}
												<span class="grid"><span class="font-medium">{row.name}</span><span class="text-sm text-muted-foreground">{row.colors}{row.note ? ` · ${row.note}` : ''}</span></span>
											{/each}
										</span>
									{:else}
										<span class="flex flex-wrap gap-2">
											{#each draft.words as word, index (index)}<span class="rounded-full bg-secondary px-3 py-1 text-secondary-foreground">{word}</span>{/each}
										</span>
									{/if}
								</span>
							{/snippet}
						</ChoiceTile>
					</div>
				{/each}
			</ChoiceGroup>
			{#if drafting.writing}<p class="text-sm text-muted-foreground" role="status">Writing three new drafts{seconds ? ` · ${seconds}` : ''}</p>{/if}
			<div class="flex flex-wrap items-center gap-3" data-rise style:--rise={options.length + 1}>
				<Button size="lg" class="max-sm:w-full sm:min-w-48" disabled={!picked || answer.saving || drafting.writing} onclick={() => picked && answer.take(picked, false)}>
					{#if answer.saving}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Saving…{:else}<Check aria-hidden="true" />{picked ? `Use ${'ABC'[selected]}` : 'Pick a draft above'}{/if}
				</Button>
				<Button
					variant="outline"
					disabled={!picked || answer.saving || drafting.writing}
					onclick={async () => {
						if (!picked) return;
						await answer.take(picked, true);
						await toEditor();
					}}><Pencil aria-hidden="true" />Edit it first</Button
				>
				<Button
					variant="ghost"
					onclick={() => {
						drafting.close();
						void toEditor();
					}}>Close the drafts</Button
				>
			</div>
		{/if}
		{#if drafting.problem}<p class="text-sm text-destructive" role="alert">{drafting.problem}</p>{/if}
		{#if options.length || drafting.problem}
			<div data-rise style:--rise={options.length + 2}>
				<NoneField
					label="None of these? Say what to change, or describe another."
					hint="Three new drafts follow what you write."
					busy={drafting.writing}
					disabled={answer.saving}
					{lang}
					onsend={(text) => drafting.others(text)}
				/>
			</div>
		{/if}
	</section>
{:else}
	<div><Button variant="outline" onclick={() => drafting.start()}><Sparkles aria-hidden="true" />Write three for me</Button></div>
{/if}
