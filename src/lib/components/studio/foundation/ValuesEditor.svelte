<script lang="ts">
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash from '@lucide/svelte/icons/trash';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { untrack } from 'svelte';
	import type { Finding } from '#lib/audit.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { VIEW_NAMES } from '#lib/studio.ts';
	import {
		checkPick,
		emptyRow,
		follow,
		keepMine,
		keywordsOf,
		laterDecided,
		rowProblems,
		sameRows,
		startRows,
		takeTheirs,
		valuesBlocked,
		type Held,
		type Row
	} from './foundation.ts';
	import { held, keyOf } from './held.svelte.ts';

	/**
	 * The values as a table to pick from: every candidate (or, while changing, every decided value)
	 * with its name, meaning and keywords editable, a tick to keep it, and rows of the person's own.
	 * Approving is only possible once five or six are picked and each is complete, so `set_values`
	 * is never sent something it would refuse. Before it is sent, the person sees what approving
	 * does, including which later decisions it marks for a second look.
	 */
	let {
		studio,
		changing,
		byValue,
		onclose
	}: {
		studio: Studio;
		/** True while decided values are being changed; false while picking from the candidates. */
		changing: boolean;
		byValue: Map<string, Finding>;
		/** Called after approving (true), and on "cancel" while changing (false). */
		onclose?: (approved: boolean) => void;
	} = $props();

	const draft = $derived(studio.state.draft!);
	const key = $derived(keyOf(draft.createdAt, changing ? 'values:change' : 'values:pick'));
	const server = $derived(startRows(draft, changing));

	// svelte-ignore state_referenced_locally
	held[key] = follow(held[key] as Held<Row[]> | undefined, server, sameRows);
	$effect(() => {
		const now = server;
		const at = key;
		untrack(() => {
			held[at] = follow(held[at] as Held<Row[]> | undefined, now, sameRows);
		});
	});

	const entry = $derived((held[key] as Held<Row[]> | undefined) ?? { base: server, value: server });
	const rows = $derived(entry.value);
	const check = $derived(checkPick(rows));
	const picked = $derived(rows.filter((row) => row.picked).length);
	const blocked = $derived(valuesBlocked(draft));
	const later = $derived(changing ? laterDecided(draft) : []);
	const dirty = $derived(!sameRows(entry.value, entry.base));
	/** Problems are shown once a row is picked and the person has had a go at it, or tried to approve. */
	let tried = $state(false);
	let confirming = $state(false);
	let problem = $state<string | null>(null);
	const sending = $derived(studio.isBusy('set_values'));

	const edit = (id: string, patch: Partial<Row>) => {
		const now = held[key] as Held<Row[]>;
		held[key] = { ...now, value: now.value.map((row) => (row.id === id ? { ...row, ...patch } : row)) };
		confirming = false;
		problem = null;
	};
	const add = () => {
		const now = held[key] as Held<Row[]>;
		held[key] = { ...now, value: [...now.value, emptyRow()] };
		confirming = false;
		queueMicrotask(() => document.getElementById(`${rowsId}-${now.value.length}-name`)?.focus());
	};
	const remove = (id: string) => {
		const now = held[key] as Held<Row[]>;
		held[key] = { ...now, value: now.value.filter((row) => row.id !== id) };
		confirming = false;
	};

	function ask() {
		tried = true;
		if (!check.ready || blocked) return;
		confirming = true;
	}

	async function approve() {
		if (!check.ready || blocked) return;
		const result = await studio.act('set_values', { values: check.picked });
		if (!result) {
			problem = studio.error ?? 'The values could not be recorded.';
			confirming = false;
			return;
		}
		// The tool's reply lists the values for a model; the panel shows them, so a line in words is enough.
		studio.notice = `${check.picked.length} values approved.`;
		delete held[key];
		confirming = false;
		tried = false;
		onclose?.(true);
	}

	function discard() {
		delete held[key];
		onclose?.(false);
	}

	const rowsId = 'values-row';
	const stepNames = (steps: string[]) => steps.map((step) => VIEW_NAMES[step as keyof typeof VIEW_NAMES] ?? step).join(', ');

	const useTheirs = () => {
		held[key] = takeTheirs(entry);
	};
	const useMine = () => {
		held[key] = keepMine(entry);
	};
</script>

<div class="grid gap-4">
	{#if entry.theirs !== undefined}
		<div class="flex flex-wrap items-center gap-3 rounded-md border-(length:--border-width) border-border bg-muted px-3 py-2 text-sm" role="status">
			<p class="min-w-0 flex-1">
				{changing ? 'The values were changed elsewhere' : 'New candidates arrived'} while you were editing.
			</p>
			<Button size="sm" variant="outline" onclick={useTheirs}>Show the new ones</Button>
			<Button size="sm" variant="ghost" onclick={useMine}>Keep my table</Button>
		</div>
	{/if}

	{#if rows.length}
		<ul class="grid gap-3" aria-label={changing ? 'The values' : 'Candidate values'}>
			{#each rows as row, i (row.id)}
				{@const problems = rowProblems(row)}
				{@const show = row.picked && problems.length > 0 && (tried || row.own || dirty)}
				{@const twice = check.twice.includes(row.id)}
				{@const remark = byValue.get(row.value.trim().toLowerCase())}
				{@const keywords = keywordsOf(row.keywords).length}
				<li
					class={[
						'grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-lg border-(length:--border-width) bg-card p-4 text-card-foreground transition-colors',
						row.picked ? 'border-ring' : 'border-border'
					]}
				>
					<input
						type="checkbox"
						id="{rowsId}-{i}-pick"
						class="mt-2.5 size-4 accent-primary"
						checked={row.picked}
						onchange={(event) => edit(row.id, { picked: event.currentTarget.checked })}
						aria-label="Keep {row.value.trim() || `value ${i + 1}`}"
					/>
					<div class="grid min-w-0 gap-2 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] md:gap-x-4">
						<label class="grid gap-1 text-xs text-muted-foreground">
							Value
							<Input
								id="{rowsId}-{i}-name"
								value={row.value}
								class="heading text-base text-foreground"
								aria-invalid={(show && !row.value.trim()) || twice}
								oninput={(event) => edit(row.id, { value: event.currentTarget.value })}
								autocomplete="off"
							/>
						</label>
						<label class="grid gap-1 text-xs text-muted-foreground md:row-span-2">
							What it means for this brand
							<textarea
								class="min-h-16 w-full min-w-0 rounded-md border-(length:--border-width) border-input bg-background px-3 py-2 text-base text-foreground shadow-xs transition-[color,box-shadow] outline-none field-sizing-content focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm dark:bg-input/30"
								rows="2"
								value={row.meaning}
								aria-invalid={show && !row.meaning.trim()}
								oninput={(event) => edit(row.id, { meaning: event.currentTarget.value })}
							></textarea>
						</label>
						<label class="grid gap-1 text-xs text-muted-foreground">
							<span>Keywords <span class={keywords >= 3 && keywords <= 5 ? '' : 'text-foreground'}>({keywords} of 3 to 5)</span></span>
							<Input
								class="text-foreground"
								value={row.keywords}
								aria-invalid={show && (keywords < 3 || keywords > 5)}
								oninput={(event) => edit(row.id, { keywords: event.currentTarget.value })}
								autocomplete="off"
							/>
						</label>
					</div>
					{#if show || twice || remark || row.own}
						<div class="col-start-2 flex flex-wrap items-start gap-x-3 gap-y-1">
							<div class="grid min-w-0 flex-1 gap-1 text-sm">
								{#if show}
									<p class="text-destructive">Still needs {problems.join(', ')}.</p>
								{/if}
								{#if twice}<p class="text-destructive">Another picked value has the same name.</p>{/if}
								{#if remark}
									<p class="flex gap-2">
										<CircleAlert class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
										<span><span class="font-medium">{remark.title}.</span> <span class="text-muted-foreground">{remark.detail}</span></span>
									</p>
								{/if}
							</div>
							{#if row.own}
								<Button variant="ghost" size="sm" onclick={() => remove(row.id)} aria-label="Remove {row.value.trim() || 'this value'}">
									<Trash />Remove
								</Button>
							{/if}
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	<div>
		<Button variant="outline" onclick={add}><Plus />{rows.length ? 'Add a value of your own' : 'Write a value'}</Button>
	</div>

	<div class="sticky bottom-0 z-10 grid gap-3 rounded-xl border-(length:--border-width) border-border bg-popover p-4 text-popover-foreground shadow-md">
		{#if confirming}
			<div class="grid gap-2" role="alertdialog" aria-labelledby="values-confirm" aria-describedby="values-confirm-detail">
				<p id="values-confirm" class="font-medium">Approve these {check.picked.length} values?</p>
				<div id="values-confirm-detail" class="grid gap-2 text-sm">
					<p>{check.picked.map((value) => value.value).join(' · ')}</p>
					<p class="text-muted-foreground">
						Every later step is chosen from these values and their keywords.{changing ? '' : ' The other candidates are deleted.'}
					</p>
					{#if later.length}
						<p class="flex gap-2 rounded-md bg-destructive/10 px-3 py-2 text-destructive">
							<TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
							<span>
								{stepNames(later)} {later.length === 1 ? 'was' : 'were'} decided on the old values. Approving marks
								{later.length === 1 ? 'it' : 'them'} for a second look: each keeps its decision until you keep it or choose
								again.
							</span>
						</p>
					{/if}
				</div>
				<div class="flex flex-wrap gap-2">
					<Button onclick={approve} disabled={sending}>
						{#if sending}<LoaderCircle class="animate-spin motion-reduce:animate-none" />Approving…{:else}Yes, approve{/if}
					</Button>
					<Button variant="ghost" onclick={() => (confirming = false)} disabled={sending}>Back to the table</Button>
				</div>
			</div>
		{:else}
			<div class="flex flex-wrap items-center gap-3">
				<p class="min-w-0 flex-1 text-sm" id="values-pick-state" role="status">
					<span class="font-medium">{picked} picked</span>
					<span class="text-muted-foreground">
						· {blocked ?? (check.ready ? 'Ready to approve.' : check.why)}
					</span>
				</p>
				{#if changing}
					<Button variant="ghost" onclick={discard}>Cancel</Button>
				{/if}
				<Button onclick={ask} disabled={!check.ready || !!blocked} aria-describedby="values-pick-state">
					{check.ready ? `Approve ${check.picked.length} values` : 'Approve the values'}
				</Button>
			</div>
		{/if}
		{#if problem}<p class="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{problem}</p>{/if}
	</div>
</div>
