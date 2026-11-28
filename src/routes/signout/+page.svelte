<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.ts';
	import Shell from '../account/Shell.svelte';
	import { withParams } from '../account/forms.ts';
	import type { PageProps } from './$types';

	/** What opening /signout shows: a button that signs out (the sign-out itself is a POST). */
	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Sign out · Brand studio</title>
</svelte:head>

<Shell mode={data.mode} user={data.user}>
	<section class="grid gap-2">
		<h1 class="heading text-3xl tracking-tight">Sign out</h1>
		{#if data.user}
			<p class="text-muted-foreground">You are signed in as {data.user.email}. Sign out on this device?</p>
		{:else}
			<p class="text-muted-foreground">You are not signed in on this device.</p>
		{/if}
	</section>
	{#if data.user}
		<form method="POST" action={withParams(page.url, '/signout', { next: null })} class="flex flex-wrap gap-3">
			<Button type="submit">Sign out</Button>
			<Button variant="ghost" href={withParams(page.url, '/account', { next: null })}>Back to your account</Button>
		</form>
	{:else}
		<div><Button href={withParams(page.url, '/signin', { next: null })}>Sign in</Button></div>
	{/if}
</Shell>
