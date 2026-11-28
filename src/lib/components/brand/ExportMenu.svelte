<script lang="ts">
	import Download from '@lucide/svelte/icons/download';
	import { at } from '#lib/at.ts';
	import { EXPORT_GROUPS, type ExportEntry } from '#lib/exports.ts';
	import { buttonVariants } from '#lib/components/ui/button/index.ts';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.ts';

	/**
	 * The quick way to a file: the first files of each group that can be had now. A menu of forty
	 * files would be a list nobody reads, so the rest are on the page under "Export".
	 */
	let { exports }: { exports: ExportEntry[] } = $props();

	/** Files a group puts into the menu. */
	const PER_GROUP = 2;

	const picks = $derived(
		EXPORT_GROUPS.flatMap((group) => exports.filter((entry) => entry.group === group && !entry.unavailable).slice(0, PER_GROUP))
	);
	const rest = $derived(exports.length - picks.length);
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger class={buttonVariants({ variant: 'outline', size: 'sm' })}>
		<Download aria-hidden="true" />Export
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="w-56 max-w-[calc(100vw-2rem)]">
		<DropdownMenu.Label class="eyebrow text-muted-foreground">Take it away as</DropdownMenu.Label>
		{#each picks as { file, href } (file)}
			<DropdownMenu.Item class="font-mono text-[13px]">
				{#snippet child({ props })}
					<!-- These are files from the server, not pages of the app. -->
					<a href={at(href)} data-sveltekit-reload {...props}><span class="truncate">{file}</span></a>
				{/snippet}
			</DropdownMenu.Item>
		{/each}
		<DropdownMenu.Separator />
		<DropdownMenu.Item>
			{#snippet child({ props })}
				<a href="#export" {...props}>{rest > 0 ? `All ${exports.length} files and how to use them` : 'How to use them'}</a>
			{/snippet}
		</DropdownMenu.Item>
	</DropdownMenu.Content>
</DropdownMenu.Root>
