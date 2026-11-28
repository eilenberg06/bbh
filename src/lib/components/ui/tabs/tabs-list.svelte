<script lang="ts" module>
	/*
	 * The row of tabs, with an indicator under the chosen one that moves to the next at the brand's
	 * speed and curve (and jumps without motion). `default` is shadcn's segmented bar, `line` a row
	 * of words with a line under the chosen one. The list hands its variant to its tabs.
	 */
	import { getContext, setContext } from 'svelte';
	import { tv, type VariantProps } from 'tailwind-variants';

	export const tabsListVariants = tv({
		base: 'group/tabs-list relative inline-flex w-fit max-w-full items-center text-muted-foreground data-[orientation=vertical]:h-auto data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch',
		variants: {
			variant: {
				default: 'h-9 rounded-lg bg-muted p-[3px]',
				line: 'h-9 gap-4 border-b-(length:--border-width) border-border data-[orientation=vertical]:gap-0 data-[orientation=vertical]:border-b-0 data-[orientation=vertical]:border-s-(length:--border-width)'
			}
		},
		defaultVariants: { variant: 'default' }
	});

	/** The indicator: the chosen tab's background in the bar, or its line in a row of words. */
	export const tabsIndicatorVariants = tv({
		base: 'pointer-events-none absolute top-0 left-0 opacity-0 group-data-[indicator=on]/tabs-list:opacity-100 data-[moving]:transition-[translate,width,height] data-[moving]:duration-(--duration) data-[moving]:ease-brand motion-reduce:transition-none!',
		variants: {
			variant: {
				default: 'rounded-md border-(length:--border-width) border-transparent bg-background shadow-sm dark:border-input dark:bg-input/30',
				line: 'border-b-2 border-primary group-data-[orientation=vertical]/tabs-list:border-b-0 group-data-[orientation=vertical]/tabs-list:border-s-2'
			}
		},
		defaultVariants: { variant: 'default' }
	});

	export type TabsListVariant = VariantProps<typeof tabsListVariants>['variant'];

	const KEY = Symbol('tabs-list');

	/** What a tab needs to know of its list. Outside a list, the default look. */
	export function getTabsListCtx(): { variant: TabsListVariant } {
		return getContext<{ variant: TabsListVariant } | undefined>(KEY) ?? { variant: 'default' };
	}

	function setTabsListCtx(ctx: { variant: TabsListVariant }) {
		setContext(KEY, ctx);
	}
</script>

<script lang="ts">
	import { Tabs as TabsPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.ts';

	let {
		ref = $bindable(null),
		class: className,
		variant = 'default',
		children,
		...restProps
	}: TabsPrimitive.ListProps & { variant?: TabsListVariant } = $props();

	// A getter, so the tabs follow when the list's variant changes.
	setTabsListCtx({
		get variant() {
			return variant;
		}
	});

	/*
	 * Where the chosen tab is, measured inside the list. Until the page runs there is no
	 * measurement; the chosen tab then draws its own background (`data-indicator="off"`), so the
	 * page reads the same without JavaScript and in the first frame.
	 */
	let box = $state<{ x: number; y: number; width: number; height: number }>();
	/** Off for the first placement, so the indicator does not fly in from the corner. */
	let moving = $state(false);

	const TRIGGERS = ':scope > [data-slot="tabs-trigger"]';

	$effect(() => {
		const list = ref;
		const line = variant === 'line';
		if (!list) return;
		let frame = 0;
		let placed = false;

		const measure = () => {
			const active = list.querySelector<HTMLElement>(`${TRIGGERS}[data-state="active"]`);
			// Not chosen, or not laid out (a list inside something closed): nothing to point at.
			if (!active || active.offsetWidth === 0) {
				box = undefined;
				return;
			}
			const upright = list.dataset.orientation === 'vertical';
			// In a row of words the line lies on the list's own border, not beside it.
			const start = line && upright ? list.clientLeft : 0;
			const bottom = line && !upright ? list.clientTop : 0;
			box = {
				x: active.offsetLeft - start,
				y: active.offsetTop,
				width: active.offsetWidth + start,
				height: active.offsetHeight + bottom
			};
			if (!placed) {
				placed = true;
				frame = requestAnimationFrame(() => (moving = true));
			}
		};

		const resize = new ResizeObserver(measure);
		const watch = () => {
			resize.observe(list);
			for (const trigger of list.querySelectorAll(TRIGGERS)) resize.observe(trigger);
		};
		// A tab chosen, added or taken away: measure again.
		const mutation = new MutationObserver(() => {
			watch();
			measure();
		});

		measure();
		watch();
		mutation.observe(list, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state', 'data-orientation'] });
		// Fonts that arrive late change the tabs' widths.
		document.fonts?.ready.then(measure, () => {});

		return () => {
			cancelAnimationFrame(frame);
			resize.disconnect();
			mutation.disconnect();
		};
	});
</script>

<TabsPrimitive.List
	bind:ref
	data-slot="tabs-list"
	data-variant={variant}
	data-indicator={box ? 'on' : 'off'}
	class={cn(tabsListVariants({ variant }), className)}
	{...restProps}
>
	<span
		aria-hidden="true"
		data-slot="tabs-indicator"
		data-moving={moving || undefined}
		class={tabsIndicatorVariants({ variant })}
		style:translate={box ? `${box.x}px ${box.y}px` : undefined}
		style:width={box ? `${box.width}px` : undefined}
		style:height={box ? `${box.height}px` : undefined}
	></span>
	{@render children?.()}
</TabsPrimitive.List>
