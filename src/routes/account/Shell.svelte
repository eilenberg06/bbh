<script lang="ts">
	import Moon from '@lucide/svelte/icons/moon';
	import Shapes from '@lucide/svelte/icons/shapes';
	import Sun from '@lucide/svelte/icons/sun';
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { withParams, type Mode } from './forms.ts';

	/**
	 * The frame of the account pages: the studio's name, light or dark, and who is signed in. Neutral
	 * shadcn look: no brand dresses these pages (the front door, /new, /join and a brand's team page wear it too). `width` is the column: narrow for the
	 * sign-in forms, wide for the lists.
	 */
	let {
		mode,
		user,
		width = 'narrow',
		children
	}: {
		mode: Mode;
		user: { email: string; admin: boolean } | null;
		width?: 'narrow' | 'wide';
		children: Snippet;
	} = $props();

	const MODES = [
		{ id: 'light', name: 'Light', icon: Sun },
		{ id: 'dark', name: 'Dark', icon: Moon }
	] as const;

	// The address of this page in the other mode, keeping `next`: a plain link, so it works without script.
	const modeHref = (id: Mode) => withParams(page.url, page.url.pathname, { mode: id === 'dark' ? 'dark' : null });
	const here = (path: string) => withParams(page.url, path, { next: null, invite: null });
</script>

<div class={['chrome min-h-screen bg-background text-foreground', mode]}>
	<a
		href="#content"
		class="sr-only rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
		>Skip to the content</a
	>
	<header class="border-b border-border">
		<!-- Wraps below `sm` rather than running off the screen at 320 px. -->
		<div class={['mx-auto flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:px-6', width === 'wide' ? 'max-w-5xl' : 'max-w-3xl']}>
			<a href={here('/')} class="flex shrink-0 items-center gap-2 text-sm font-semibold">
				<span class="grid size-7 place-items-center rounded-md bg-primary text-primary-foreground">
					<Shapes class="size-4" aria-hidden="true" />
				</span>
				<span class="max-sm:sr-only">Brand studio</span>
			</a>
			<div class="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
				<nav class="inline-flex shrink-0 rounded-md border border-border p-0.5" aria-label="Colour mode">
					{#each MODES as { id, name, icon: Icon } (id)}
						<a
							href={modeHref(id)}
							data-sveltekit-replacestate
							data-sveltekit-reset="false"
							aria-current={mode === id ? 'true' : undefined}
							class={[
								'inline-flex h-7 items-center gap-1.5 rounded-sm px-2 text-xs font-medium transition-colors',
								mode === id ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'
							]}
						>
							<Icon class="size-3.5" aria-hidden="true" />
							<span class="max-sm:sr-only">{name}</span>
						</a>
					{/each}
				</nav>
				{#if page.data.devBypass}
					<a
						href="?signedout=1"
						data-sveltekit-reload
						class="shrink-0 rounded-md border border-dashed border-foreground px-2 py-1 font-mono text-xs"
						title="The dev server lets every visitor in as {page.data.devBypass}. Follow this to look at the product signed out (?signedout=0 to come back)."
						>Dev bypass</a
					>
				{/if}
				{#if user}
					{#if user.admin}
						<Button variant="ghost" size="sm" href={here('/admin')}>Team</Button>
					{/if}
					<Button variant="ghost" size="sm" href={here('/account')} class="min-w-0">
						<span class="truncate max-sm:sr-only">{user.email}</span><span class="sm:hidden">Account</span>
					</Button>
					<form method="POST" action={withParams(page.url, '/signout', { next: null, invite: null })}>
						<Button type="submit" variant="outline" size="sm">Sign out</Button>
					</form>
				{:else}
					<Button variant="ghost" size="sm" href={here('/signin')}>Sign in</Button>
				{/if}
			</div>
		</div>
	</header>

	<main id="content" tabindex="-1" class={['mx-auto outline-none grid grid-cols-1 gap-8 px-4 pt-10 pb-24 sm:px-6 sm:pt-16', width === 'wide' ? 'max-w-5xl' : 'max-w-md']}>
		{@render children()}
	</main>
</div>
