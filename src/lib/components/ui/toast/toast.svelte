<script lang="ts">
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import XIcon from '@lucide/svelte/icons/x';
	import type { HTMLLiAttributes } from 'svelte/elements';
	import { buttonVariants } from '#lib/components/ui/button/index.ts';
	import { cn, type WithElementRef } from '#lib/utils.ts';
	import type { ToastAction, ToastVariant } from './toaster.svelte.ts';

	/**
	 * One toast as it looks: an icon for its kind, a title, a line of description, an action and a
	 * close button. `<Toaster />` puts these in the corner; the kit also draws one in place.
	 */
	let {
		ref = $bindable(null),
		title,
		description,
		variant = 'default',
		action,
		onclose,
		class: className,
		...restProps
	}: WithElementRef<Omit<HTMLLiAttributes, 'title'>, HTMLLIElement> & {
		title: string;
		description?: string;
		variant?: ToastVariant;
		action?: ToastAction;
		onclose?: () => void;
	} = $props();
</script>

<li
	bind:this={ref}
	data-slot="toast"
	data-variant={variant}
	class={cn(
		'group/toast relative flex w-full items-start gap-3 rounded-lg border-(length:--border-width) bg-popover p-4 pe-10 text-sm text-popover-foreground shadow-lg outline-none',
		'focus-visible:ring-[3px] focus-visible:ring-ring/50',
		'data-[variant=destructive]:border-destructive/50',
		className
	)}
	{...restProps}
>
	{#if variant === 'success'}
		<CircleCheck aria-hidden="true" class="mt-0.5 size-4 shrink-0 text-primary" />
	{:else if variant === 'destructive'}
		<CircleAlert aria-hidden="true" class="mt-0.5 size-4 shrink-0 text-destructive" />
	{/if}
	<div class="grid min-w-0 flex-1 gap-1">
		<p class={['font-medium leading-snug break-words', variant === 'destructive' && 'text-destructive']}>{title}</p>
		{#if description}<p class="leading-snug break-words text-muted-foreground">{description}</p>{/if}
		{#if action}
			<div class="mt-2">
				<button
					type="button"
					class={buttonVariants({ variant: 'outline', size: 'sm' })}
					onclick={() => {
						action.onClick();
						onclose?.();
					}}>{action.label}</button
				>
			</div>
		{/if}
	</div>
	<button
		type="button"
		class="absolute end-2 top-2 inline-flex size-6 items-center justify-center rounded-sm text-muted-foreground opacity-70 transition-opacity outline-none hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-4"
		onclick={() => onclose?.()}
	>
		<XIcon aria-hidden="true" />
		<span class="sr-only">Close notification</span>
	</button>
</li>
