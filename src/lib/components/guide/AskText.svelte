<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { at } from '#lib/at.ts';
	import { SECTIONS, lengthNote, type TextField } from '#lib/components/studio/foundation/foundation.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { Answer } from './answer.svelte.ts';
	import Drafts from './Drafts.svelte';
	import type { Guide } from './guide.svelte.ts';
	import Question from './Question.svelte';

	/**
	 * One text to write. `idea`: the name and the idea a fresh brand starts from (`start_brand`, as
	 * the start page's form does). `strategy:<section>`: the section's question, an example from
	 * another brand as a quiet line, and one field; where the server has a model, three drafts can
	 * be written and one taken.
	 */
	let { guide, id }: { guide: Guide; id: 'idea' | `strategy:${TextField}` } = $props();

	const studio = $derived(guide.studio);
	const draft = $derived(studio.state.draft);
	// svelte-ignore state_referenced_locally
	const field = id === 'idea' ? null : (id.slice('strategy:'.length) as TextField);
	const section = field ? SECTIONS[field] : null;

	// ---------- the idea ----------

	// svelte-ignore state_referenced_locally
	let name = $state(guide.name);
	let idea = $state('');
	let problem = $state('');
	const starting = $derived(studio.isBusy('start_brand'));

	async function start(event: SubmitEvent) {
		event.preventDefault();
		problem = '';
		if (!name.trim()) return void (problem = 'Give it a name. A working name is fine.');
		if (!idea.trim()) return void (problem = 'Describe the idea in a few sentences.');
		const result = await studio.act('start_brand', { name: name.trim(), idea: idea.trim(), material: '', replace: false });
		if (!result) {
			problem = studio.error ?? 'The brand could not be started.';
			studio.error = null;
		} else studio.notice = null;
	}

	// ---------- a strategy section ----------

	// svelte-ignore state_referenced_locally
	const answer = field ? new Answer<string>(guide, field, studio.state.draft?.strategy[field] ?? '') : null;
	const long = $derived(answer ? lengthNote(answer.value) : undefined);

	/** Each section's `asks` as a question; the `asks` itself is the line under it. */
	const QUESTIONS: Record<TextField, string> = {
		purpose: 'Why does the brand exist?',
		mission: 'What does it do today?',
		vision: 'What is different if it succeeds?',
		audience: 'Who is it for?',
		positioning: 'What sets it apart?'
	};

	const FIELD =
		'w-full min-w-0 rounded-md border-(length:--border-width) border-input bg-background px-3 py-3 text-base shadow-xs transition-[color,box-shadow] outline-none field-sizing-content placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring aria-invalid:border-destructive dark:bg-input/30';
</script>

{#if !field || !section || !answer}
	<div class="grid gap-6">
		{#if draft}
			<!-- Looked back at: the idea is what the brand was started from, and stays. -->
			<Question title="The idea {draft.name} started from" />
			<p class="max-w-2xl text-lg text-pretty whitespace-pre-line" lang={draft.language}>{draft.idea || 'No idea was written down: the brand was read from its material.'}</p>
			<p class="text-sm text-muted-foreground">
				Starting over from another idea discards the brand. That is done on <a class="underline underline-offset-4" href={at('/start')}>the start page</a>.
			</p>
		{:else}
			<Question title="What is the idea?" why="Two to four sentences are enough: what it is, who it is for, and why it should exist." />
			<form class="grid max-w-3xl gap-5" onsubmit={start} data-rise style:--rise="1">
				<div class="grid gap-2 sm:max-w-sm">
					<Label for="guide-name">Name</Label>
					<Input id="guide-name" bind:value={name} autocomplete="organization" maxlength={80} aria-describedby="guide-name-hint" />
					<p id="guide-name-hint" class="text-xs text-muted-foreground">A working name is fine.</p>
				</div>
				<div class="grid gap-2">
					<Label for="guide-answer">The idea</Label>
					<textarea id="guide-answer" bind:value={idea} rows="5" class={FIELD} aria-invalid={problem ? 'true' : undefined}></textarea>
				</div>
				{#if problem}<p class="text-sm text-destructive" role="alert">{problem}</p>{/if}
				<div class="flex flex-wrap items-center gap-3">
					<Button type="submit" size="lg" disabled={starting || !name.trim() || !idea.trim()} class="max-sm:w-full">
						{#if starting}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Starting…{:else}Start with the idea<ArrowRight aria-hidden="true" />{/if}
					</Button>
					<Button type="button" variant="ghost" onclick={() => guide.setWay(undefined)}>There is a brand already</Button>
				</div>
			</form>
		{/if}
	</div>
{:else}
	<div class="grid gap-6">
		<Question eyebrow={section.title} title={QUESTIONS[field]} why={section.asks} />
		<div class="grid max-w-3xl gap-3" data-rise style:--rise="1">
			<label for="guide-answer" class="sr-only">{section.title}</label>
			<textarea
				id="guide-answer"
				class={[FIELD, 'min-h-28 text-lg']}
				rows="3"
				value={answer.value}
				lang={draft?.language}
				aria-describedby="guide-example"
				aria-invalid={answer.problem ? 'true' : undefined}
				oninput={(event) => answer.set(event.currentTarget.value)}
				onkeydown={(event) => {
					if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
						event.preventDefault();
						void answer.save();
					}
				}}
			></textarea>
			<p id="guide-example" class="text-sm text-pretty text-muted-foreground"><span class="font-medium">Another brand answered:</span> {section.example}</p>
			{#if long && !answer.problem}<p class="text-sm text-muted-foreground" role="status">{long}</p>{/if}
			{#if answer.problem}<p class="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{answer.problem}</p>{/if}
		</div>
		<div class="flex flex-wrap items-center gap-3" data-rise style:--rise="2">
			<Button size="lg" variant={answer.drafting.open ? 'outline' : 'default'} disabled={answer.saving || answer.empty} onclick={() => answer.save()} class="max-sm:w-full">
				{#if answer.saving}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Saving…{:else}Save and continue<ArrowRight aria-hidden="true" />{/if}
			</Button>
		</div>
		{#if studio.state.agent}
			<Drafts {answer} label={section.title.toLowerCase()} editorId="guide-answer" lang={draft?.language} />
		{/if}
	</div>
{/if}
