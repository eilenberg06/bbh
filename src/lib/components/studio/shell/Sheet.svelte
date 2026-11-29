<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/utils.ts';

	/**
	 * A panel that slides in over the studio from one side: the brand so far, the gates on a phone.
	 * It stays in the page while closed (inert and out of view), so it slides at the brand's speed
	 * without a fixed duration. Escape and the backdrop close it; focus goes in when it opens and
	 * back to where it was when it closes.
	 */
	let {
		open = $bindable(false),
		side = 'right',
		title,
		class: className,
		children
	}: { open?: boolean; side?: 'left' | 'right'; title: string; class?: string; children: Snippet } = $props();

	let panel = $state<HTMLElement>();
	let returnTo: HTMLElement | null = null;
	const id = $props.id();

	$effect(() => {
		if (!open || !panel) return;
		returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		panel.focus();
		return () => {
			// Back to the button that opened it, unless the person has moved on to something else.
			if (returnTo?.isConnected && (!document.activeElement || document.activeElement === document.body || panel?.contains(document.activeElement)))
				returnTo.focus();
		};
	});

	function keydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.stopPropagation();
			open = false;
			return;
		}
		if (event.key !== 'Tab' || !panel) return;
		// Keep the keyboard inside while it is open.
		const focusable = [...panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
			(element) => element.offsetParent !== null
		);
		if (!focusable.length) return;
		const first = focusable[0];
		const last = focusable[focusable.length - 1];
		if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first.focus();
		}
	}
</script>

<div class={['fixed inset-0 z-50', !open && 'pointer-events-none']} inert={!open}>
	<button
		type="button"
		tabindex="-1"
		aria-hidden="true"
		class={['absolute inset-0 size-full cursor-default bg-foreground/30 transition-opacity', open ? 'opacity-100' : 'opacity-0']}
		onclick={() => (open = false)}
	></button>
	<div
		bind:this={panel}
		role="dialog"
		aria-modal="true"
		aria-labelledby="{id}-title"
		tabindex="-1"
		onkeydown={keydown}
		class={cn(
			'absolute inset-y-0 flex w-[min(26rem,100%)] flex-col bg-background text-foreground shadow-lg transition-transform outline-none',
			side === 'right' ? 'right-0 border-s' : 'left-0 border-e',
			open ? 'translate-x-0' : side === 'right' ? 'translate-x-full' : '-translate-x-full',
			className
		)}
	>
		<div class="flex h-14 shrink-0 items-center gap-2 border-b px-4">
			<h2 id="{id}-title" class="heading min-w-0 flex-1 truncate text-base">{title}</h2>
			<button
				type="button"
				class="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
				onclick={() => (open = false)}
				aria-label="Close"
			>
				<X class="size-4" aria-hidden="true" />
			</button>
		</div>
		<div class="min-h-0 flex-1 overflow-y-auto">
			{@render children()}
		</div>
	</div>
</div>
