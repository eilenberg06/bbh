<script lang="ts">
	import Download from '@lucide/svelte/icons/download';
	import { buttonVariants } from '#lib/components/ui/button/index.ts';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.ts';
	import { EXPORTS } from './kit.ts';
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger class={buttonVariants({ variant: 'outline', size: 'sm' })}>
		<Download aria-hidden="true" />Export
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="w-44">
		<DropdownMenu.Label class="eyebrow text-muted-foreground">Take it away as</DropdownMenu.Label>
		{#each EXPORTS as { file } (file)}
			<DropdownMenu.Item class="font-mono text-[13px]">
				{#snippet child({ props })}
					<!-- These are files from the server, not pages of the app. -->
					<a href="/brand/export/{file}" data-sveltekit-reload {...props}>{file}</a>
				{/snippet}
			</DropdownMenu.Item>
		{/each}
		<DropdownMenu.Separator />
		<DropdownMenu.Item>
			{#snippet child({ props })}
				<a href="#export" {...props}>How to use them</a>
			{/snippet}
		</DropdownMenu.Item>
	</DropdownMenu.Content>
</DropdownMenu.Root>
