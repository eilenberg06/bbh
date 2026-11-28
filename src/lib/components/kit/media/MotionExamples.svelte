<script lang="ts">
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { onMount, tick, type Snippet } from 'svelte';
	import type { Draft } from '#lib/brand.ts';
	import Theme from '#lib/components/brand/Theme.svelte';
	import { copyOf, type Mode } from '#lib/components/brand/kit.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { lookOf } from '#lib/theme.ts';
	import { Replay } from './replay.svelte.ts';

	/**
	 * The brand's motion on the four moves an interface makes most: something enters, something
	 * answers the pointer, a switch changes state, a dialog opens. Each plays once on arrival and
	 * again on "Replay". Everything moves with `--duration` and `--easing`, so the page can slow it
	 * down by setting that one variable. With `reduced` the moves become fades in place, the way
	 * they should play for a reader who asked their system for less motion.
	 */
	let {
		draft,
		mode,
		duration,
		reduced = false,
		replay = 0
	}: {
		draft: Draft;
		/** The page's mode: the switch starts there, so it always turns the other way first. */
		mode: Mode;
		/** The duration the examples play at (the brand's, or slowed down), for parts that sit inside a look of their own. */
		duration: string;
		reduced?: boolean;
		replay?: number;
	} = $props();

	const copy = $derived(copyOf(draft));
	const look = $derived(lookOf(draft));

	// Enter
	const enter = new Replay();
	const on = (property: string, run: Replay) => (run.moving ? property : '');

	// Hover: the pointer does it; on a touch screen "Replay" lifts it for a moment.
	let lifted = $state(false);
	let liftTimer: ReturnType<typeof setTimeout> | undefined;
	function lift() {
		clearTimeout(liftTimer);
		lifted = true;
		liftTimer = setTimeout(() => (lifted = false), 1100);
	}

	// Switch
	// svelte-ignore state_referenced_locally: only the starting position; the switch is the reader's after that
	let dark = $state(mode === 'dark');
	let switchTimer: ReturnType<typeof setTimeout> | undefined;
	function flip() {
		clearTimeout(switchTimer);
		dark = !dark;
		switchTimer = setTimeout(() => (dark = !dark), 1100);
	}

	// Dialog
	let open = $state(false);
	let dialogTimer: ReturnType<typeof setTimeout> | undefined;
	let opener = $state<HTMLElement | null>(null);
	let first = $state<HTMLElement | null>(null);
	async function show(focus = true) {
		clearTimeout(dialogTimer);
		open = true;
		await tick();
		// The panel turns visible once its transition has begun; until then it cannot take focus.
		if (focus) requestAnimationFrame(() => requestAnimationFrame(() => first?.focus({ preventScroll: true })));
	}
	function hide(focus = true) {
		clearTimeout(dialogTimer);
		open = false;
		if (focus) opener?.focus({ preventScroll: true });
	}
	function replayDialog() {
		clearTimeout(dialogTimer);
		if (open) {
			open = false;
			dialogTimer = setTimeout(() => show(false), 500);
		} else show(false);
	}

	function all() {
		enter.play();
		lift();
		flip();
		replayDialog();
	}

	onMount(() => {
		enter.play();
		return () => {
			enter.stop();
			clearTimeout(liftTimer);
			clearTimeout(switchTimer);
			clearTimeout(dialogTimer);
		};
	});
	let seen = 0;
	$effect(() => {
		if (replay > seen) {
			seen = replay;
			all();
		}
	});

	const stage = 'relative grid min-h-52 place-items-center overflow-hidden rounded-lg bg-muted/60 p-5';
</script>

{#snippet example(title: string, what: string, again: () => void, body: Snippet)}
	<div class="grid content-start gap-3 rounded-xl border-(length:--border-width) border-border bg-card p-4 text-card-foreground shadow-sm sm:p-5">
		<div class="flex items-start justify-between gap-3">
			<div class="min-w-0">
				<h3 class="font-medium">{title}</h3>
				<p class="text-sm text-muted-foreground">{what}</p>
			</div>
			<Button variant="ghost" size="sm" class="no-print shrink-0" onclick={again} aria-label={`Replay: ${title}`}><RotateCcw /> Replay</Button>
		</div>
		{@render body()}
	</div>
{/snippet}

<div class="grid gap-5 md:grid-cols-2">
	{#snippet enterBody()}
		<div class={stage}>
			<div
				class={[
					'w-full max-w-xs rounded-lg border-(length:--border-width) border-border bg-popover p-4 text-popover-foreground shadow-lg',
					on(reduced ? 'transition-opacity' : 'transition-[opacity,translate,scale]', enter)
				]}
				style:opacity={enter.at}
				style:translate={reduced ? undefined : `0 ${(1 - enter.at) * 0.75}rem`}
				style:scale={reduced ? undefined : 0.96 + enter.at * 0.04}
			>
				<p class="heading line-clamp-2">{copy.headline}</p>
				<p class="mt-1 line-clamp-2 text-sm text-muted-foreground">{copy.body}</p>
			</div>
		</div>
	{/snippet}
	{@render example('Enter', 'Fades in, rises and grows a little: a message, a card, a menu.', () => enter.play(), enterBody)}

	{#snippet hoverBody()}
		<div class={stage}>
			<div
				data-on={lifted}
				class={[
					'grid w-full max-w-xs gap-3 rounded-lg border-(length:--border-width) border-border bg-card p-4 shadow-sm',
					reduced
						? 'transition-shadow hover:shadow-lg focus-within:shadow-lg data-[on=true]:shadow-lg'
						: 'transition-[translate,box-shadow] hover:-translate-y-1 hover:shadow-lg focus-within:-translate-y-1 focus-within:shadow-lg data-[on=true]:-translate-y-1 data-[on=true]:shadow-lg'
				]}
			>
				<p class="heading line-clamp-2">{copy.headline}</p>
				<div class="flex flex-wrap gap-2">
					<Button size="sm" class={lifted ? 'bg-primary/90' : ''}>{copy.button}</Button>
					<Button size="sm" variant="outline">{draft.name}</Button>
				</div>
			</div>
		</div>
	{/snippet}
	{@render example('Hover and focus', 'Lifts towards the pointer and settles back. Try it with the mouse or the Tab key.', lift, hoverBody)}

	{#snippet switchBody()}
		<div class={stage}>
			<div class="grid w-full max-w-xs gap-3">
				<label class="flex items-center justify-between gap-3 text-sm font-medium">
					Dark
					<button
						type="button"
						role="switch"
						aria-checked={dark}
						aria-label="Dark"
						class={['flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors', dark ? 'bg-primary' : 'bg-input']}
						onclick={() => {
							clearTimeout(switchTimer);
							dark = !dark;
						}}
					>
						<span class={['block size-5 rounded-full bg-background shadow-sm', reduced ? '' : 'transition-[translate]', dark ? 'translate-x-5' : 'translate-x-0']}></span>
					</button>
				</label>
				<!-- The look sets the brand's own duration again, so the slowed one is set once more inside it. -->
				<Theme {look} mode={dark ? 'dark' : 'light'} class="overflow-hidden rounded-lg">
					<div class="rounded-lg border-(length:--border-width) border-border bg-card p-4 text-card-foreground transition-colors" style:--duration={duration}>
						<p class="heading line-clamp-1">{draft.name}</p>
						<p class="mt-1 line-clamp-2 text-sm text-muted-foreground transition-colors" style:--duration={duration}>{copy.body}</p>
					</div>
				</Theme>
			</div>
		</div>
	{/snippet}
	{@render example('Switch', 'The thumb slides, the colours cross over. Nothing jumps.', flip, switchBody)}

	{#snippet dialogBody()}
		<div class={stage}>
			<Button bind:ref={opener} variant="outline" onclick={() => show()} aria-haspopup="dialog" aria-expanded={open}>{copy.button}</Button>
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions: a click beside the panel closes it, as in a real dialog; the keyboard closes it with Escape -->
			<div
				class={['absolute inset-0 bg-background/70 transition-[opacity,visibility]', open ? 'visible opacity-100' : 'invisible opacity-0']}
				aria-hidden="true"
				onclick={() => hide()}
			></div>
			<div
				role="dialog"
				aria-label={copy.headline}
				inert={!open}
				tabindex="-1"
				onkeydown={(event) => {
					if (event.key === 'Escape') hide();
				}}
				class={[
					'absolute inset-x-5 top-1/2 mx-auto grid max-w-xs -translate-y-1/2 gap-3 rounded-lg border-(length:--border-width) border-border bg-popover p-4 text-popover-foreground shadow-lg',
					reduced ? 'transition-[opacity,visibility]' : 'transition-[opacity,scale,visibility]',
					open ? 'visible scale-100 opacity-100' : ['invisible opacity-0', reduced ? '' : 'scale-95']
				]}
			>
				<p class="heading line-clamp-2">{copy.headline}</p>
				<p class="line-clamp-2 text-sm text-muted-foreground">{copy.body}</p>
				<div class="flex justify-end gap-2">
					<Button size="sm" variant="ghost" onclick={() => hide()}>Close</Button>
					<Button bind:ref={first} size="sm" onclick={() => hide()}>{copy.button}</Button>
				</div>
			</div>
		</div>
	{/snippet}
	{@render example('Dialog', 'The backdrop fades, the panel grows into place, and leaves the same way. Escape closes it.', replayDialog, dialogBody)}
</div>
