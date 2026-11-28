<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.ts';
	import Notice from '../account/Notice.svelte';
	import Shell from '../account/Shell.svelte';
	import { actionOf, withParams } from '../account/forms.ts';
	import type { PageProps } from './$types';

	/**
	 * Joining a brand by invite. Signed in: one button. Signed out: make an account with this
	 * invite, or sign in and come back here. A plain form; it works without script.
	 */
	let { data, form }: PageProps = $props();

	const view = $derived(data.view);
	// The links out keep the light or dark mode the page is in.
	const keep = (path: string) => {
		const [where, query = ''] = path.split('?');
		const params = Object.fromEntries(new URLSearchParams(query));
		return withParams(page.url, where, { invite: null, ...params });
	};
	let busy = $state(false);
</script>

<svelte:head>
	<title>Join a brand · Brand studio</title>
</svelte:head>

<Shell mode={data.mode} user={data.user}>
	<section class="grid gap-2">
		<p class="eyebrow text-muted-foreground">Invite</p>
		<h1 class="heading text-3xl tracking-tight break-words">
			{#if view.kind === 'refused'}
				This invite cannot be used
			{:else if view.brand}
				Join {view.brand}
			{:else}
				Create your account
			{/if}
		</h1>
	</section>

	{#if view.kind === 'refused'}
		<Notice>{view.message}</Notice>
		<div class="flex flex-wrap gap-3">
			<Button href={keep('/')} variant="outline">{data.user ? 'Your brands' : 'Back to the start'}</Button>
		</div>
	{:else if view.kind === 'choose'}
		<p class="text-muted-foreground">
			{view.brand
				? `You were invited to work on ${view.brand}. With an account you can open its studio, its brand kit and its team.`
				: 'You were invited to make an account.'}
		</p>
		<div class="grid gap-3 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6">
			<Button href={keep(view.signup)} class="w-full">Create an account</Button>
			{#if view.signin}
				<Button href={keep(view.signin)} variant="outline" class="w-full">I have an account: sign in</Button>
				<p class="text-xs text-muted-foreground">After signing in you come back here to join.</p>
			{/if}
		</div>
	{:else if view.kind === 'member'}
		<Notice tone="done">You already belong to {view.brand}.</Notice>
		<div class="flex flex-wrap gap-3">
			<Button href={keep(view.home)}>Open {view.brand}</Button>
		</div>
	{:else}
		<p class="text-muted-foreground">
			You are signed in as <span class="font-medium text-foreground break-all">{data.user?.email}</span>. Joining makes you one of the
			people of {view.brand}: you can change everything in it and invite others.
		</p>
		{#if form?.message}
			<Notice>{form.message}</Notice>
		{/if}
		<form
			method="POST"
			action={actionOf(page.url, 'join')}
			use:enhance={() => {
				busy = true;
				return async ({ update }) => {
					await update();
					busy = false;
				};
			}}
		>
			<Button type="submit" disabled={busy} class="w-full sm:w-fit">Join {view.brand}</Button>
		</form>
	{/if}
</Shell>
