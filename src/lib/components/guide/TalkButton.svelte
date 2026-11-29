<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Mic from '@lucide/svelte/icons/mic';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { microphoneBlocked } from '#lib/components/studio/chat/speech.svelte.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Guide } from './guide.svelte.ts';
	import { Talk, speechKnownMissing } from './talk.svelte.ts';

	/**
	 * The guide's microphone: one round button, held to talk to the studio's assistant about the
	 * screen that is open. Held with the pointer, with Enter while it has the focus, or with Space
	 * anywhere in the guide unless the keyboard is in a field that takes text: on a tile, a button
	 * or a link Space talks and does not work that control (Enter still does).
	 * Above it one line says what is going on: listening and the words heard, thinking, the reply's
	 * sentence, or what went wrong; an act the assistant asks the person to confirm stands there
	 * as a card with "Do it" and "No". It floats at the bottom centre; on a small screen it has a
	 * slim bar of its own along the bottom instead, because there a floating button would cover
	 * the full-width button of whatever screen is open. The page keeps room for what stands here,
	 * measured into `--talk-room` on the body: on a small screen the bar and whatever is said above
	 * it (the page ends that much later, and a row of options sticks its own button above it); on
	 * a wide one the idle button floats as it is and only a line or a card asks for room, which
	 * the guide's main column then leaves free (GuideShell). Only where the server has a model and
	 * the browser a microphone.
	 */
	let { guide, screen }: { guide: Guide; /** The open screen's key: what was said about the last one does not follow into the next. */ screen: string } = $props();

	// svelte-ignore state_referenced_locally
	const talk = new Talk(guide);
	onDestroy(() => talk.stop());

	/** Known only in the browser: whether a microphone can be asked for here at all. */
	let able = $state(false);
	onMount(() => {
		able = microphoneBlocked() === null && !speechKnownMissing();
	});
	const shown = $derived(able && guide.studio.state.agent && !talk.gone);

	$effect(() => {
		void screen;
		untrack(() => talk.forget());
	});

	const listening = $derived(talk.status === 'listening');
	const working = $derived(talk.status === 'starting' || talk.status === 'thinking');
	const cards = $derived(talk.cards);
	let answering = $state<string | null>(null);

	/** The one line above the button; nothing while there is nothing to say. */
	const line = $derived.by(() => {
		if (talk.problem) return talk.problem;
		if (talk.status === 'starting') return 'Opening the microphone…';
		if (listening) return 'Listening…';
		if (talk.status === 'thinking') return 'Thinking…';
		// A card says its own sentence.
		return cards.length ? '' : (talk.said ?? '');
	});

	let button = $state<HTMLButtonElement>();
	/** The pointer is over the button or the keyboard on it: the hint says how it works. */
	let near = $state(false);
	/** Which pointer holds the button, so another finger lifting does not end the turn. */
	let pointer: number | null = null;
	/** Space is held to talk. */
	let spaceHeld = false;
	/** When Space came up, so the click a browser may still make of it is told apart. */
	let spaceUpAt = -1;

	// How much of the page's end this covers, for the page to keep free.
	let area = $state<HTMLElement>();
	let stack = $state<HTMLElement>();
	const talking = $derived(line !== '' || cards.length > 0);
	$effect(() => {
		const [box, above, saying] = [area, stack, talking];
		if (!box || !above) return;
		const measure = () => {
			// The bar's height, or the floating button with the gap under it.
			const under = window.innerHeight - box.getBoundingClientRect().top;
			const small = matchMedia('(width < 48rem)').matches;
			// 8 px of air between the page's last line and what is said.
			const room = saying ? under + above.offsetHeight + 8 : small ? under : 0;
			document.body.style.setProperty('--talk-room', `${Math.round(room)}px`);
		};
		// The words heard grow line by line, and the bar changes with the window's width.
		const observer = new ResizeObserver(measure);
		observer.observe(box);
		observer.observe(above);
		measure();
		return () => {
			observer.disconnect();
			document.body.style.removeProperty('--talk-room');
		};
	});

	function press(event: PointerEvent) {
		if (event.button !== 0 || pointer !== null) return;
		pointer = event.pointerId;
		try {
			button?.setPointerCapture(event.pointerId);
		} catch {
			// Without capture, leaving the button ends the turn (pointerleave below).
		}
		void talk.down();
	}
	function lift(event: PointerEvent) {
		if (event.pointerId !== pointer) return;
		pointer = null;
		talk.up();
	}
	/** Leaving only counts where the pointer is not captured; captured, the hold goes on until it lifts. */
	function leave(event: PointerEvent) {
		if (event.pointerId === pointer && !button?.hasPointerCapture(event.pointerId)) lift(event);
	}

	// Space on the button is taken by the window's handlers below, like everywhere else.
	function keyDown(event: KeyboardEvent) {
		if (event.key !== 'Enter') return;
		// The key works the microphone by being held; it must not also click.
		event.preventDefault();
		if (!event.repeat) void talk.down();
	}
	function keyUp(event: KeyboardEvent) {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		talk.up();
	}

	/** Where Space is a character or opens a list: the only places it does not talk. */
	const TAKES_TEXT =
		'textarea, select, [contenteditable]:not([contenteditable="false"]), input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="reset"], [type="image"], [type="range"], [type="color"], [type="file"])';

	/**
	 * In the capture phase, and stopped there: a tile, button or link that has the focus must not
	 * hear the Space that talks (a button and a checkbox act when the key comes up).
	 */
	function windowDown(event: KeyboardEvent) {
		if (!shown || event.key !== ' ') return;
		if (!spaceHeld) {
			if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
			const active = document.activeElement;
			if (active instanceof Element && active.closest(TAKES_TEXT)) return;
		}
		// Held, Space talks; it neither scrolls the page nor works what has the focus.
		event.preventDefault();
		event.stopPropagation();
		if (event.repeat || spaceHeld) return;
		spaceHeld = true;
		void talk.down();
	}
	function windowUp(event: KeyboardEvent) {
		if (event.key !== ' ' || !spaceHeld) return;
		event.preventDefault();
		event.stopPropagation();
		spaceHeld = false;
		spaceUpAt = event.timeStamp;
		talk.up();
	}
	/** A click the browser still makes of that Space (no pointer made it, right after the key came up) does nothing. */
	function windowClick(event: MouseEvent) {
		if (event.detail !== 0 || spaceUpAt < 0 || event.timeStamp - spaceUpAt > 100) return;
		spaceUpAt = -1;
		event.preventDefault();
		event.stopPropagation();
	}
	/** The window lost the keyboard or the page was hidden: no key or pointer comes up any more. */
	function letGo() {
		spaceHeld = false;
		pointer = null;
		talk.up();
	}
</script>

<svelte:window onkeydowncapture={windowDown} onkeyupcapture={windowUp} onclickcapture={windowClick} onblur={letGo} />
<svelte:document onvisibilitychange={() => document.hidden && letGo()} />

{#if shown}
	<!-- Room at the end of the page on a small screen for the bar and what is said above it, so neither hides the last line. -->
	<div class="h-[var(--talk-room,4rem)] shrink-0 md:hidden" aria-hidden="true"></div>

	<div
		bind:this={area}
		class="fixed inset-x-0 bottom-0 z-20 flex justify-center max-md:h-16 max-md:items-center max-md:border-t max-md:border-border max-md:bg-background/95 max-md:backdrop-blur-sm md:pointer-events-none md:bottom-4"
		data-talk={talk.status}
	>
		<button
			bind:this={button}
			type="button"
			class={[
				'pointer-events-auto inline-flex size-12 shrink-0 touch-none items-center justify-center rounded-full border-(length:--border-width) shadow-md transition-all outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring md:size-14',
				listening
					? 'border-primary bg-primary text-primary-foreground ring-4 ring-ring motion-safe:scale-110'
					: 'border-border bg-card text-card-foreground hover:bg-secondary hover:text-secondary-foreground'
			]}
			aria-pressed={listening}
			aria-label="Hold to talk to the assistant"
			aria-keyshortcuts="Space"
			aria-busy={working}
			onpointerdown={press}
			onpointerup={lift}
			onpointercancel={lift}
			onpointerleave={(event) => ((near = false), leave(event))}
			onpointerenter={() => (near = true)}
			onlostpointercapture={lift}
			onkeydown={keyDown}
			onkeyup={keyUp}
			onfocus={(event) => (near = event.currentTarget.matches(':focus-visible'))}
			onblur={() => ((near = false), pointer === null && talk.up())}
			oncontextmenu={(event) => event.preventDefault()}
		>
			{#if working}
				<LoaderCircle class="size-6 animate-spin motion-reduce:animate-none" aria-hidden="true" />
			{:else}
				<Mic class={['size-6', talk.status === 'speaking' && 'text-primary motion-safe:animate-pulse']} aria-hidden="true" />
			{/if}
		</button>

		<!-- What is going on, above the button. Only the controls in it take a click. -->
		<div bind:this={stack} class="pointer-events-none absolute inset-x-0 bottom-full flex flex-col items-center gap-2 px-4 pb-2">
			{#each cards as card (card.id)}
				<div
					class="pointer-events-auto flex max-w-md flex-wrap items-center gap-3 rounded-lg border-(length:--border-width) border-border bg-card p-3 text-sm text-card-foreground shadow-md"
					role="group"
					aria-label="The assistant asks"
				>
					<p class="min-w-0 flex-1 basis-60 break-words">{card.sentence}</p>
					<div class="flex gap-2">
						<Button
							size="sm"
							disabled={answering !== null || working}
							onclick={async () => {
								answering = card.id;
								await talk.answer(card, true);
								answering = null;
							}}
						>
							{#if answering === card.id}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />{:else}<Check aria-hidden="true" />{/if}Do it
						</Button>
						<Button size="sm" variant="ghost" disabled={answering !== null || working} onclick={() => talk.answer(card, false)}>No</Button>
					</div>
				</div>
			{/each}

			<p
				class={[
					'pointer-events-auto max-w-md rounded-lg border-(length:--border-width) border-border bg-card px-3 py-2 text-sm break-words text-card-foreground shadow-md',
					!line && 'sr-only',
					talk.problem && 'text-destructive'
				]}
				aria-live="polite"
			>
				{line}{#if listening && talk.heard}<span class="block text-muted-foreground">{talk.heard}</span>{/if}
			</p>

			{#if !line && !cards.length}
				<!-- The button's name says the same to a screen reader. -->
				<p
					class={['rounded-full bg-card px-3 py-1.5 text-sm text-card-foreground shadow-md transition-opacity', near ? 'opacity-100' : 'opacity-0']}
					aria-hidden="true"
				>
					Hold to talk, or hold Space
				</p>
			{/if}
		</div>
	</div>
{/if}
