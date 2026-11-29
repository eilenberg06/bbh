<script lang="ts">
	import { Portal } from 'bits-ui';
	import { onMount, tick } from 'svelte';
	import { cn } from '#lib/utils.ts';
	import Toast from './toast.svelte';
	import { toaster as pageToaster, type Toaster } from './toaster.svelte.ts';

	/**
	 * Where the toasts appear: a corner of the screen (the bottom on a phone), at the end of
	 * <body>. Toasts never take the focus; Alt+T moves it to the newest, Tab goes through them,
	 * Escape closes the one in focus, and the focus goes back where it was. A toast waits while
	 * the pointer or the focus is on the toasts, or the tab is hidden, so nothing vanishes unread.
	 */
	let {
		toaster = pageToaster,
		label = 'Notifications',
		class: className
	}: { toaster?: Toaster; label?: string; class?: string } = $props();

	const me = Symbol('toaster');
	onMount(() => {
		toaster.claim(me);
		return () => {
			for (const timer of timers.values()) clearTimeout(timer.handle);
			toaster.release(me);
		};
	});
	const shown = $derived(toaster.shows(me));

	let list = $state<HTMLOListElement>();
	let hovering = $state(false);
	let focused = $state(false);
	let hidden = $state(false);
	const paused = $derived(hovering || focused || hidden);

	/** Where the focus was before Alt+T, to give it back when the toasts are done with. */
	let returnTo: HTMLElement | null = null;

	// ---------- time ----------

	type Timer = { left: number; since: number; handle?: ReturnType<typeof setTimeout> };
	const timers = new Map<number, Timer>();

	$effect(() => {
		if (!shown) return;
		const running = toaster.toasts.filter((toast) => !toast.closing && Number.isFinite(toast.duration));
		const now = Date.now();
		for (const toast of running) {
			let timer = timers.get(toast.id);
			if (!timer) timers.set(toast.id, (timer = { left: toast.duration, since: now }));
			if (paused && timer.handle !== undefined) {
				clearTimeout(timer.handle);
				timer.handle = undefined;
				timer.left -= now - timer.since;
			} else if (!paused && timer.handle === undefined) {
				timer.since = now;
				timer.handle = setTimeout(() => toaster.dismiss(toast.id), Math.max(0, timer.left));
			}
		}
		for (const [id, timer] of timers)
			if (!running.some((toast) => toast.id === id)) {
				clearTimeout(timer.handle);
				timers.delete(id);
			}
	});

	// ---------- leaving ----------

	const leaving = new Set<number>();

	/*
	 * A closing toast plays its motion (the brand's duration, none with reduced motion) and is
	 * then removed. Waiting for the element's own animations works for any duration, zero included.
	 */
	$effect(() => {
		if (!shown) return;
		const closing = toaster.toasts.filter((toast) => toast.closing && !leaving.has(toast.id)).map((toast) => toast.id);
		if (!closing.length) return;
		for (const id of closing) leaving.add(id);
		tick().then(() => {
			for (const id of closing) {
				const element = list?.querySelector<HTMLElement>(`[data-toast-id="${id}"]`);
				const motions = element?.getAnimations() ?? [];
				Promise.allSettled(motions.map((motion) => motion.finished)).then(() => {
					if (element) handFocusOn(element);
					leaving.delete(id);
					toaster.remove(id);
				});
			}
		});
	});

	/** Focus inside a toast that goes moves to the next toast, or back to where it came from. */
	function handFocusOn(element: HTMLElement) {
		if (!element.contains(document.activeElement)) return;
		const others = [...(list?.querySelectorAll<HTMLElement>('[data-slot="toast"]:not([data-state="closed"])') ?? [])];
		const next = others.find((other) => element.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) ?? others.at(-1);
		if (next) next.focus();
		else if (returnTo?.isConnected) returnTo.focus();
		if (!next) returnTo = null;
	}

	// ---------- keyboard ----------

	function onWindowKeydown(event: KeyboardEvent) {
		if (!shown || !event.altKey || event.code !== 'KeyT') return;
		const newest = list?.querySelector<HTMLElement>('[data-slot="toast"]:not([data-state="closed"]):last-of-type');
		if (!newest) return;
		event.preventDefault();
		if (!list?.contains(document.activeElement)) returnTo = document.activeElement as HTMLElement | null;
		newest.focus();
	}

	function onListKeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape') return;
		const element = (event.target as HTMLElement).closest<HTMLElement>('[data-slot="toast"]');
		const id = Number(element?.dataset.toastId);
		if (!id) return;
		// Only this toast: a dialog under it must not close too.
		event.stopPropagation();
		toaster.dismiss(id);
	}
</script>

<svelte:window onkeydown={onWindowKeydown} />
<svelte:document onvisibilitychange={() => (hidden = document.hidden)} />

{#if shown}
	<Portal>
		<section
			aria-label="{label} (Alt+T)"
			class={cn('pointer-events-none fixed right-4 bottom-4 left-4 z-[100] print:hidden sm:left-auto sm:w-[22rem]', className)}
			onpointerenter={() => (hovering = true)}
			onpointerleave={() => (hovering = false)}
			onfocusin={() => (focused = true)}
			onfocusout={(event) => (focused = !!list?.contains(event.relatedTarget as Node | null))}
		>
			<!-- Polite: read out after whatever the person is doing, never in the middle of it. -->
			<!-- svelte-ignore a11y_no_noninteractive_element_interactions (Escape on a toast closes it) -->
			<ol bind:this={list} aria-live="polite" class="grid gap-2" onkeydown={onListKeydown}>
				{#each toaster.toasts as item (item.id)}
					<Toast
						data-toast-id={item.id}
						data-state={item.closing ? 'closed' : 'open'}
						tabindex={0}
						title={item.title}
						description={item.description}
						variant={item.variant}
						action={item.action}
						onclose={() => toaster.dismiss(item.id)}
						class="pointer-events-auto duration-(--duration) ease-brand motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:slide-out-to-right-4"
					/>
				{/each}
			</ol>
		</section>
	</Portal>
{/if}
