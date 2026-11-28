<script lang="ts">
	// The neutral look of the account pages. The voice page at /voice stays unstyled: links to it reload.
	import '../app.css';
	import Plus from '@lucide/svelte/icons/plus';
	import BrandCard from '#lib/components/front/BrandCard.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import Shell from './account/Shell.svelte';
	import { withParams } from './account/forms.ts';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	/**
	 * The front door. Signed out: what this is, in two sentences, and sign in. Signed in: one's
	 * brands and the way to start another; for our team, every brand and who belongs to it.
	 */
	let { data }: PageProps = $props();

	const link = (path: string) => withParams(page.url, path, { next: null, invite: null });
</script>

<svelte:head>
	<title>Brand studio</title>
	<meta name="description" content="Bring the brand you have, or just the idea, and leave with a complete design system." />
</svelte:head>

<Shell mode={data.mode} user={data.user} width="wide">
	{#if !data.user}
		<section class="grid max-w-2xl gap-5">
			<p class="eyebrow text-muted-foreground">Brand studio</p>
			<h1 class="heading text-4xl leading-[1.05] tracking-tight sm:text-5xl">Bring the brand you have. Or just the idea.</h1>
			<p class="text-lg text-muted-foreground">
				The studio reads what your brand already has, or leads you from an idea, to a complete design system: colours, type,
				shape, voice and a logo. You leave with a brand kit to share and the files and an MCP server to build with.
			</p>
			<div class="flex flex-wrap items-center gap-3">
				<Button size="lg" href={link('/signin')}>Sign in</Button>
				<p class="text-sm text-muted-foreground">Accounts are by invitation. Ask your colleague or our team for an invite link.</p>
			</div>
		</section>
	{:else}
		<section class="flex flex-wrap items-end gap-4">
			<div class="grid gap-2">
				<p class="eyebrow text-muted-foreground">Your brands</p>
				<h1 class="heading text-3xl tracking-tight">
					{data.mine.length ? `${data.mine.length} brand${data.mine.length === 1 ? '' : 's'}` : 'No brand yet'}
				</h1>
			</div>
			<Button href={link('/new')} class="ms-auto max-sm:w-full"><Plus />Start a new brand</Button>
		</section>

		{#if data.mine.length}
			<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
				{#each data.mine as brand (brand.id)}
					<BrandCard {brand} mode={data.mode} />
				{/each}
			</div>
		{:else}
			<p class="rounded-xl border-(length:--border-width) border-dashed border-border p-6 text-sm text-muted-foreground">
				Start a brand of your own, or ask a colleague to invite you to theirs: their invite link adds you to it.
			</p>
		{/if}

		{#if data.all}
			<section class="grid gap-4" aria-labelledby="all-title">
				<div class="grid gap-1">
					<h2 id="all-title" class="heading text-xl">Every brand</h2>
					<p class="text-sm text-muted-foreground">
						For our team: {data.all.length} brand{data.all.length === 1 ? '' : 's'} on this server, with the people of each.
					</p>
				</div>
				{#if data.all.length}
					<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
						{#each data.all as { brand, members } (brand.id)}
							<BrandCard {brand} {members} mode={data.mode} />
						{/each}
					</div>
				{:else}
					<p class="text-sm text-muted-foreground">No brands yet.</p>
				{/if}
			</section>
		{/if}
	{/if}

	<p class="text-xs text-muted-foreground">
		Also here: the <a href="/voice" data-sveltekit-reload class="underline underline-offset-4">voice logo generator</a>.
	</p>
</Shell>
