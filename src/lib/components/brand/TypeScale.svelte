<script lang="ts">
	import type { Copy } from './kit.ts';

	/** The sizes type is set in: Tailwind's scale, which a shadcn/ui project already has. */
	let { copy }: { copy: Copy } = $props();

	const SIZES = [
		{ name: 'Display', px: 48, set: 'heading text-5xl/[1.05]' },
		{ name: 'Heading 1', px: 36, set: 'heading text-4xl/[1.1]' },
		{ name: 'Heading 2', px: 30, set: 'heading text-3xl/[1.15]' },
		{ name: 'Heading 3', px: 24, set: 'heading text-2xl/[1.2]' },
		{ name: 'Lead', px: 20, set: 'text-xl/7' },
		{ name: 'Body', px: 16, set: 'text-base/6' },
		{ name: 'Small', px: 14, set: 'text-sm/5' },
		{ name: 'Caption', px: 12, set: 'text-xs/4 text-muted-foreground' },
		{ name: 'Mono', px: 14, set: 'font-mono text-sm/5' }
	];
</script>

<ul>
	{#each SIZES as size (size.name)}
		<li class="grid grid-cols-[5.5rem_1fr] items-baseline gap-3 border-t border-border py-2.5 first:border-t-0 first:pt-0">
			<span class="eyebrow text-muted-foreground">{size.name}<br /><span class="font-mono tracking-normal normal-case">{size.px} px</span></span>
			<span class="{size.set} line-clamp-2 min-w-0">{copy.headline}</span>
		</li>
	{/each}
</ul>
