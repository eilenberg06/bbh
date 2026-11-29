<script lang="ts" generics="T extends string | Competitor[] | string[]">
	import Check from '@lucide/svelte/icons/check';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Quote from '@lucide/svelte/icons/quote';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Undo from '@lucide/svelte/icons/undo-2';
	import { tick, untrack, type Snippet } from 'svelte';
	import type { Finding } from '#lib/audit.ts';
	import type { Competitor } from '#lib/brand.ts';
	import { todoOf } from '#lib/components/studio/shell/frame.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import {
		SECTIONS,
		follow,
		lengthNote,
		keepMine,
		sectionInput,
		sectionProblem,
		takeTheirs,
		type Basis,
		type Field,
		type Held
	} from './foundation.ts';
	import { Drafting } from './drafting.svelte.ts';
	import { held, inTurn, keyOf, savedHere } from './held.svelte.ts';
	import { draftValue, type AnyDraft } from './suggest.ts';
	import ThreeDrafts from './ThreeDrafts.svelte';

	/**
	 * One strategy section: what it asks, an example, where its answer came from, the audit's
	 * remarks on it, and its editor. It saves on its own (`set_strategy` with this section only).
	 * What the person types is kept in `held`, so a refresh of the state never overwrites it: if the
	 * section changed elsewhere meanwhile, both versions are offered. Where the server has a model
	 * and the section is open or has a remark, "Write three for me" has three drafts written; a
	 * pick goes into the editor like typed text, so it is saved, undone and held the same way.
	 */
	type EditorProps = { value: T; set: (value: T) => void; save: () => void; id: string; describedby: string; invalid: boolean };

	let {
		studio,
		field,
		server,
		same,
		basis,
		quote,
		findings = [],
		editor
	}: {
		studio: Studio;
		field: Field;
		/** What the server has for this section now. */
		server: T;
		same: (a: T, b: T) => boolean;
		/** What the reading of the material said about this section, if it was read. */
		basis?: Basis;
		quote?: string;
		findings?: Finding[];
		editor: Snippet<[EditorProps]>;
	} = $props();

	const section = $derived(SECTIONS[field]);
	const key = $derived(keyOf(studio.state.draft?.createdAt, field));
	const id = $derived(`strategy-${field}`);

	// Before the first paint, so the editor never works on the server's own object.
	// svelte-ignore state_referenced_locally
	held[key] = follow(held[key] as Held<T> | undefined, server, same);
	$effect(() => {
		const now = server;
		const at = key;
		untrack(() => {
			held[at] = follow(held[at] as Held<T> | undefined, now, same);
		});
	});

	const entry = $derived((held[key] as Held<T> | undefined) ?? { base: server, value: server });
	const dirty = $derived(!same(entry.value, entry.base));
	const empty = $derived(!sectionInput(field, entry.value)[field]?.length);
	const savedEmpty = $derived(!sectionInput(field, server)[field]?.length);
	const long = $derived(typeof entry.value === 'string' ? lengthNote(entry.value) : undefined);

	let saving = $state(false);
	let problem = $state<string | null>(null);
	let justSaved = $state(false);

	const set = (value: T) => {
		const now = held[key] as Held<T>;
		held[key] = { ...now, value };
		problem = null;
		justSaved = false;
	};

	async function save() {
		const value = (held[key] as Held<T>).value;
		if (saving || !dirty) return;
		const why = sectionProblem(field, value);
		if (why) {
			problem = why;
			return;
		}
		saving = true;
		problem = null;
		const result = await inTurn(() => studio.act('set_strategy', sectionInput(field, value)));
		saving = false;
		if (!result) {
			problem = studio.error ?? 'It could not be saved.';
			return;
		}
		// Typing may have gone on while it saved: that stays, measured against what was saved.
		const now = held[key] as Held<T>;
		// The card says "Saved." itself; the tool's reply ("Recorded: mission.") is for a model.
		studio.notice = null;
		held[key] = follow({ base: JSON.parse(JSON.stringify(value)) as T, value: now.value }, server, same);
		savedHere[key] = true;
		justSaved = true;
	}

	const undo = () => set(JSON.parse(JSON.stringify(entry.base)) as T);

	/** The other version in a line, for the choice between the two. */
	function line(value: T): string {
		if (typeof value === 'string') return value.trim();
		return (value as (string | Competitor)[])
			.map((item) => (typeof item === 'string' ? item : item.name))
			.filter(Boolean)
			.join(', ');
	}

	const status = $derived.by((): { text: string; tone: 'quiet' | 'check' | 'done' | 'edit' } | undefined => {
		if (dirty) return { text: 'Not saved', tone: 'edit' };
		if (savedHere[key]) return { text: 'Saved by you', tone: 'done' };
		if (savedEmpty) return { text: 'Open', tone: 'quiet' };
		if (basis === 'stated') return { text: 'From the material', tone: 'done' };
		if (basis === 'implied') return { text: 'Read between the lines', tone: 'check' };
		return undefined;
	});
	const fromReading = $derived(!dirty && !savedHere[key] && !savedEmpty && (basis === 'stated' || basis === 'implied'));

	// Three drafts from the model, on request. The first remark on the section is what they should settle.
	// svelte-ignore state_referenced_locally
	const drafting = new Drafting(
		studio,
		() => field,
		() => findings[0]?.id
	);
	const canWrite = $derived(studio.state.agent && (savedEmpty || findings.length > 0));

	/** "Use this" saves the draft as it is; "Edit first" only puts it into the editor. */
	async function take(draft: AnyDraft, edit: boolean) {
		set(draftValue(draft) as T);
		if (!edit) await save();
		drafting.close();
		await tick();
		// The drafts are gone: the keyboard goes on where the text now is.
		document.getElementById(id)?.focus();
	}

	async function closeDrafts() {
		drafting.close();
		await tick();
		(document.getElementById(`${id}-write`) ?? document.getElementById(id))?.focus();
	}

	const useTheirs = () => {
		held[key] = takeTheirs(entry);
	};
	const useMine = () => {
		held[key] = keepMine(entry);
	};
</script>

<section
	class={[
		'grid min-w-0 grid-cols-1 gap-3 rounded-xl border-(length:--border-width) bg-card p-5 text-card-foreground transition-colors',
		dirty ? 'border-ring' : 'border-border'
	]}
	aria-labelledby="{id}-title"
>
	<div class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
		<h3 id="{id}-title" class="heading text-lg">
			<label for={id}>{section.title}</label>
		</h3>
		{#if status}
			<span
				class={[
					'inline-flex shrink-0 items-center gap-1 rounded-full border-(length:--border-width) px-2 py-0.5 text-xs font-medium',
					status.tone === 'done' && 'border-transparent bg-primary/10 text-foreground',
					status.tone === 'check' && 'border-ring text-foreground',
					status.tone === 'edit' && 'border-transparent bg-accent text-accent-foreground',
					status.tone === 'quiet' && 'border-border text-muted-foreground'
				]}
			>
				{#if status.tone === 'done'}<Check class="size-3" aria-hidden="true" />{/if}
				{#if status.tone === 'check'}<CircleAlert class="size-3" aria-hidden="true" />{/if}
				{status.text}
			</span>
		{/if}
	</div>

	<div id="{id}-asks" class="grid gap-1 text-sm">
		<p>{section.asks}</p>
		<p class="text-muted-foreground"><span class="font-medium">For example:</span> {section.example}</p>
	</div>

	{#if fromReading}
		<div class="flex gap-2 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
			<Quote class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
			<p class="min-w-0">
				{#if basis === 'implied'}
					Read between the lines of the material, so check that it is right{quote ? ', from' : '.'}
				{:else}
					Said in the material{quote ? ':' : '.'}
				{/if}
				{#if quote}<q class="text-foreground">{quote}</q>{/if}
			</p>
		</div>
	{:else if savedEmpty && !dirty && (basis === 'open' || basis === 'unbacked')}
		<p class="text-sm text-muted-foreground">
			{basis === 'open'
				? 'The material does not answer this, so it is up to you.'
				: 'Something was read for this, but no line of the material backs it, so it was left out. Write it as it is.'}
		</p>
	{/if}

	{@render editor({ value: entry.value, set, save, id, describedby: `${id}-asks`, invalid: !!problem })}

	{#if entry.theirs !== undefined}
		<div class="grid gap-2 rounded-md border-(length:--border-width) border-border bg-muted px-3 py-2 text-sm" role="status">
			<p>
				Changed elsewhere while you were typing{line(entry.theirs) ? ' to:' : '.'}
				{#if line(entry.theirs)}<q class="text-foreground">{line(entry.theirs)}</q>{/if}
			</p>
			<div class="flex flex-wrap gap-2">
				<Button size="sm" variant="outline" onclick={useTheirs}>Use that</Button>
				<Button size="sm" variant="ghost" onclick={useMine}>Keep mine</Button>
			</div>
		</div>
	{/if}

	{#each findings as finding (finding.id)}
		<p class="flex gap-2 text-sm">
			<CircleAlert class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
			<span>
				<span class="font-medium">{finding.title}.</span> <span class="text-muted-foreground">{finding.detail}</span>
				{#if todoOf(finding)}<span class="mt-0.5 block">{todoOf(finding)}</span>{/if}
			</span>
		</p>
	{/each}

	{#if drafting.open}
		<ThreeDrafts
			drafts={drafting.drafts}
			label={section.title.toLowerCase()}
			writing={drafting.writing}
			problem={drafting.problem}
			busy={saving}
			lang={studio.state.draft?.language}
			onuse={(draft) => take(draft, false)}
			onedit={(draft) => take(draft, true)}
			onothers={() => drafting.others()}
			onclose={closeDrafts}
		/>
	{/if}

	{#if long && !problem}
		<p class="text-sm text-muted-foreground" role="status">{long}</p>
	{/if}

	{#if problem}
		<p class="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{problem}</p>
	{/if}

	<div class="flex flex-wrap items-center gap-2">
		<Button size="sm" onclick={save} disabled={!dirty || saving || empty}>
			{#if saving}<LoaderCircle class="animate-spin motion-reduce:animate-none" />Saving…{:else}Save {section.title.toLowerCase()}{/if}
		</Button>
		{#if dirty && !saving}
			<Button size="sm" variant="ghost" onclick={undo}><Undo />Undo changes</Button>
		{/if}
		{#if canWrite && !drafting.open}
			<Button id="{id}-write" size="sm" variant="outline" onclick={() => drafting.start()}><Sparkles />Write three for me</Button>
		{/if}
		<span class="text-xs text-muted-foreground" role="status">
			{#if justSaved && !dirty}Saved.{:else if dirty && empty}{savedEmpty ? 'Write an answer to save it.' : 'A section cannot be emptied, only answered anew: write a new answer or undo.'}{:else if dirty}Ctrl+Enter saves.{/if}
		</span>
	</div>
</section>
