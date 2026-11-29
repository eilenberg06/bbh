<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import X from '@lucide/svelte/icons/x';
	import { tick } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { elapsedText } from '#lib/components/studio/shell/frame.ts';
	import { hexesIn } from './foundation.ts';
	import type { AnyDraft, Drafts } from './suggest.ts';

	/**
	 * The drafts the model wrote for one strategy section, each in the section's own shape (a
	 * text, competitor rows, personality words) under the few words that set it apart. One is marked
	 * like a radio button (arrow keys move the mark); "Use this" takes a draft as it is, "Edit
	 * first" puts it into the editor. Below: three others, or close. It knows nothing of the studio:
	 * the page that shows it says what a pick does.
	 */
	let {
		drafts,
		label,
		writing = false,
		problem = null,
		busy = false,
		lang,
		onuse,
		onedit,
		onothers,
		onclose
	}: {
		/** What arrived: three drafts, sometimes two; nothing before the first answer. */
		drafts: Drafts | null;
		/** The section in the middle of a sentence: "vision", "competitors". */
		label: string;
		/** True while the model writes. */
		writing?: boolean;
		/** Why nothing could be written, in one sentence. */
		problem?: string | null;
		/** True while a pick is being saved: the buttons wait. */
		busy?: boolean;
		/** The language the drafts are written in (the brand's). */
		lang?: string;
		onuse: (draft: AnyDraft, index: number) => void;
		onedit: (draft: AnyDraft, index: number) => void;
		onothers: () => void;
		onclose: () => void;
	} = $props();

	const uid = $props.id();
	const options = $derived<AnyDraft[]>(drafts?.options ?? []);
	const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];
	const heading = $derived(
		writing ? `Writing three drafts of the ${label}` : options.length ? `${COUNT[options.length] ?? options.length} ${options.length === 1 ? 'draft' : 'drafts'} of the ${label}` : `Drafts of the ${label}`
	);

	let marked = $state(0);
	let root = $state<HTMLElement>();
	const radios: (HTMLElement | undefined)[] = $state([]);

	/** Focus is taken only when it is nowhere (the button that opened this is gone) or already in here. */
	const mayFocus = () => {
		const active = document.activeElement;
		return !active || active === document.body || !!root?.contains(active);
	};

	// New drafts: the mark starts at the first, and the keyboard lands on it.
	$effect(() => {
		if (!drafts || writing) return;
		marked = 0;
		void tick().then(() => {
			if (mayFocus()) radios[0]?.focus();
		});
	});
	// Opened, or writing again: the keyboard stays with this card instead of falling to the top of the page.
	$effect(() => {
		if (writing && mayFocus()) root?.focus();
	});

	let seconds = $state('');
	$effect(() => {
		if (!writing) return;
		const since = Date.now();
		seconds = '';
		const timer = setInterval(() => (seconds = elapsedText((Date.now() - since) / 1000)), 1000);
		return () => clearInterval(timer);
	});

	function mark(index: number, focus = false) {
		marked = (index + options.length) % options.length;
		if (focus) radios[marked]?.focus();
	}

	function keys(event: KeyboardEvent, index: number) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowRight') mark(index + 1, true);
		else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') mark(index - 1, true);
		else if (event.key === 'Home') mark(0, true);
		else if (event.key === 'End') mark(options.length - 1, true);
		else if (event.key === ' ' || event.key === 'Enter') mark(index);
		else return;
		event.preventDefault();
	}
</script>

<section
	bind:this={root}
	tabindex="-1"
	class="@container grid min-w-0 gap-3 rounded-lg border-(length:--border-width) border-border bg-muted/50 p-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring sm:p-4"
	aria-labelledby="{uid}-title"
>
	<div class="flex items-start justify-between gap-3">
		<h4 id="{uid}-title" class="eyebrow text-muted-foreground" role="status">
			{#if writing}
				<span class="inline-flex items-center gap-2">
					<LoaderCircle class="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
					<span>{heading}…{seconds ? ` ${seconds}` : ''}</span>
				</span>
			{:else}
				{heading}
			{/if}
		</h4>
		<Button variant="ghost" size="icon-sm" class="-me-1 -mt-1 shrink-0" aria-label="Close the drafts" title="Close" onclick={onclose}>
			<X />
		</Button>
	</div>

	{#if problem && !writing}
		<p class="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{problem}</p>
	{/if}

	{#if options.length && !writing}
		{#if drafts?.kind === 'competitors'}
			<p class="text-sm text-muted-foreground">
				These names and colours come from what the model knows, not from your material. Check them before you rely on them.
			</p>
		{/if}

		<div class="grid grid-cols-1 gap-3 @3xl:grid-cols-3" role="radiogroup" aria-labelledby="{uid}-title">
			{#each options as draft, i (i)}
				{@const on = marked === i}
				<div
					class={[
						'grid min-w-0 grid-rows-[1fr_auto] gap-3 rounded-lg border-(length:--border-width) bg-card p-3 text-card-foreground transition-colors',
						on ? 'border-ring' : 'border-border'
					]}
				>
					<div
						bind:this={radios[i]}
						role="radio"
						aria-checked={on}
						aria-labelledby="{uid}-angle-{i}"
						aria-describedby="{uid}-body-{i}"
						tabindex={on ? 0 : -1}
						class="grid min-w-0 cursor-pointer content-start gap-2 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
						onclick={() => mark(i)}
						onkeydown={(event) => keys(event, i)}
					>
						<p class="flex items-center gap-2 text-xs font-medium text-muted-foreground">
							<span
								class={[
									'grid size-4 shrink-0 place-items-center rounded-full border-(length:--border-width)',
									on ? 'border-primary' : 'border-input'
								]}
								aria-hidden="true"
							>
								{#if on}<span class="size-2 rounded-full bg-primary"></span>{/if}
							</span>
							<span id="{uid}-angle-{i}" class="min-w-0 break-words" {lang}>{draft.angle || `Draft ${i + 1}`}</span>
						</p>
						<div id="{uid}-body-{i}" class="grid min-w-0 gap-2 text-sm" {lang}>
							{#if 'text' in draft}
								{#each draft.text.split(/\n+/).filter((line) => line.trim()) as paragraph, at (at)}
									<p class="break-words text-pretty">{paragraph}</p>
								{/each}
							{:else if 'rows' in draft}
								<ul class="grid gap-2">
									{#each draft.rows as row, at (at)}
										{@const swatches = hexesIn(row.colors)}
										<li class="grid min-w-0 gap-0.5 border-t-(length:--border-width) border-border pt-2 first:border-t-0 first:pt-0">
											<span class="font-medium break-words">{row.name}</span>
											{#if row.colors}
												<span class="flex min-w-0 flex-wrap items-center gap-1.5 text-muted-foreground">
													{#each swatches.slice(0, 3) as hex (hex)}
														<span
															class="size-3.5 shrink-0 rounded-sm border-(length:--border-width) border-border"
															style:background-color={hex}
															aria-hidden="true"
														></span>
													{/each}
													<span class="min-w-0 break-words">{row.colors}</span>
												</span>
											{/if}
											{#if row.note}<span class="break-words text-muted-foreground">{row.note}</span>{/if}
										</li>
									{/each}
								</ul>
							{:else}
								<ul class="flex flex-wrap gap-1.5">
									{#each draft.words as word, at (at)}
										<li class="rounded-full border-(length:--border-width) border-border bg-secondary px-3 py-0.5 text-secondary-foreground">
											{word}
										</li>
									{/each}
								</ul>
							{/if}
						</div>
					</div>
					<div class="flex flex-wrap gap-2">
						<Button
							size="sm"
							variant={on ? 'default' : 'outline'}
							disabled={busy}
							aria-describedby="{uid}-angle-{i}"
							onclick={() => (mark(i), onuse(draft, i))}
						>
							Use this
						</Button>
						<Button size="sm" variant="ghost" disabled={busy} aria-describedby="{uid}-angle-{i}" onclick={() => (mark(i), onedit(draft, i))}>
							Edit first
						</Button>
					</div>
				</div>
			{/each}
		</div>
	{/if}

	{#if !writing}
		<div class="flex flex-wrap items-center gap-2">
			<Button size="sm" variant="outline" disabled={busy} onclick={onothers}>
				<RefreshCw />{options.length ? 'Write three others' : 'Try again'}
			</Button>
			<Button size="sm" variant="ghost" onclick={onclose}>Close</Button>
		</div>
	{/if}
</section>
