<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import Copy from '@lucide/svelte/icons/copy';
	import { onMount } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { EXPORTS } from './kit.ts';

	/** The exports with what each is for, and the command that installs the theme. */
	let { origin, hasLogo }: { origin: string; hasLogo: boolean } = $props();

	// The server only knows its address as the request reached it; behind a proxy that can be the
	// wrong scheme. Once the page runs in the browser, the address bar is the better source.
	let seen = $state<string>();
	onMount(() => {
		seen = location.origin;
	});
	const command = $derived(`npx shadcn@latest add ${seen ?? origin}/brand/export/theme.json`);
	let copied = $state(false);

	async function copy() {
		try {
			await navigator.clipboard.writeText(command);
			copied = true;
			setTimeout(() => (copied = false), 1600);
		} catch {
			// No clipboard access (an insecure origin, a denied permission): the text can still be selected.
		}
	}
</script>

<ul>
	{#each EXPORTS as { file, what } (file)}
		<li class="grid gap-x-8 gap-y-1 border-t border-border py-3 sm:grid-cols-[9rem_1fr]">
			<a
				href="/brand/export/{file}"
				data-sveltekit-reload
				class="font-mono text-[13px] font-medium underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground"
			>
				{file}
			</a>
			<div class="min-w-0 text-sm text-muted-foreground">
				{what}
				{#if file.startsWith('logo') && !hasLogo}Available once the logo is chosen.{/if}
				{#if file === 'theme.json'}
					<div class="mt-2 flex max-w-full items-center gap-1 rounded-md border border-border bg-card py-1 ps-3 pe-1 text-foreground">
						<code class="min-w-0 flex-1 overflow-x-auto py-1 font-mono text-xs whitespace-nowrap">{command}</code>
						<Button variant="ghost" size="icon-sm" onclick={copy} aria-label="Copy the install command" class="shrink-0">
							{#if copied}<Check aria-hidden="true" />{:else}<Copy aria-hidden="true" />{/if}
						</Button>
					</div>
					<span class="sr-only" aria-live="polite">{copied ? 'Copied' : ''}</span>
				{/if}
			</div>
		</li>
	{/each}
</ul>
