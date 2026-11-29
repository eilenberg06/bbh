<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.ts';

	/**
	 * One answer of a guide screen as a large tile that is itself the control: a radio in a group
	 * where one of several is picked (`role="radio"`), a button that answers at once, or a link. A
	 * visual on top, then a letter or an icon, a short title and at most one line of what happens.
	 * Selected, it carries a bold border in the brand colour, a ring and a check mark; hover and the
	 * keyboard's focus show the same at a lower strength. `quiet`: another tile is selected, so this
	 * one steps back.
	 */
	let {
		kind = 'button',
		selected = false,
		emphasis = false,
		quiet = false,
		busy = false,
		disabled = false,
		letter,
		icon: Icon,
		title,
		line,
		lang,
		href,
		visual,
		element = $bindable(),
		class: className,
		...rest
	}: Omit<HTMLAttributes<HTMLElement>, 'title'> & {
		kind?: 'radio' | 'button' | 'link';
		selected?: boolean;
		/** The answer most people give (confirming what is there): its icon in the brand colour, its edge a little stronger. */
		emphasis?: boolean;
		quiet?: boolean;
		busy?: boolean;
		disabled?: boolean;
		/** A, B, C: the only mark of the option's letter (an sr-only "Option A" goes with it). */
		letter?: string;
		icon?: typeof Check;
		title: string;
		line?: string;
		/** The language of the title and the line, where they are the brand's own words. */
		lang?: string;
		href?: string;
		visual?: Snippet;
		element?: HTMLElement;
		class?: string;
	} = $props();

	const tag = $derived(kind === 'link' ? 'a' : 'button');
</script>

<svelte:element
	this={tag}
	bind:this={element}
	{...rest}
	href={kind === 'link' && !disabled ? href : undefined}
	type={tag === 'button' ? 'button' : undefined}
	role={kind === 'radio' ? 'radio' : undefined}
	aria-checked={kind === 'radio' ? selected : undefined}
	aria-pressed={kind === 'button' && selected ? true : undefined}
	aria-busy={busy || undefined}
	aria-disabled={kind === 'link' && disabled ? true : undefined}
	disabled={tag === 'button' ? disabled : undefined}
	data-selected={selected || undefined}
	class={cn(
		'group/tile relative flex min-h-30 w-full min-w-0 flex-col overflow-hidden rounded-xl border-2 bg-card text-start text-card-foreground outline-none',
		'transition-[border-color,box-shadow,opacity,translate] focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
		selected
			? 'border-primary shadow-md ring-2 ring-primary'
			: emphasis
				? 'border-primary/50 shadow-sm hover:border-primary hover:shadow-md focus-visible:border-primary'
				: 'border-border shadow-sm hover:border-primary/60 hover:shadow-md focus-visible:border-primary/60',
		disabled && !selected && 'cursor-not-allowed opacity-60 hover:border-border hover:shadow-sm',
		className
	)}
>
	{#if visual}
		<span class={cn('relative block min-h-0 flex-1 border-b border-border transition-opacity empty:hidden', quiet && 'opacity-70 group-hover/tile:opacity-100 group-focus-visible/tile:opacity-100')}>
			{@render visual()}
		</span>
	{/if}
	<span class={cn('flex gap-3 p-4', visual ? 'items-start' : 'flex-1 items-center')}>
		{#if letter}
			<span
				class={cn(
					'grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold transition-colors',
					selected ? 'bg-primary text-primary-foreground' : 'bg-foreground text-background'
				)}
				aria-hidden="true">{letter}</span
			>
			<span class="sr-only">Option {letter}:</span>
		{:else if Icon}
			<span class={cn('grid size-10 shrink-0 place-items-center rounded-lg transition-colors', selected || emphasis ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground')} aria-hidden="true">
				<Icon class="size-5" />
			</span>
		{/if}
		<span class="grid min-w-0 flex-1 gap-0.5">
			<span class="heading text-base/snug break-words sm:text-lg/snug" {lang}>{title}</span>
			{#if line}<span class="line-clamp-2 text-sm text-pretty break-words text-muted-foreground" {lang}>{line}</span>{/if}
		</span>
	</span>
	{#if busy}
		<span class="absolute end-3 top-3 grid size-8 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm" aria-hidden="true">
			<LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" />
		</span>
	{:else if selected}
		<span class="absolute end-3 top-3 grid size-8 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm" aria-hidden="true">
			<Check class="size-5" strokeWidth={3} />
		</span>
	{/if}
</svelte:element>
