<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.ts';
	import Shell from '../account/Shell.svelte';
	import { modeOf, withParams } from '../account/forms.ts';

	/** The team's page refused: someone signed in who is not on the team, or something broke. */
	const mode = $derived(modeOf(page.url));
	const user = $derived((page.data.user as { email: string; admin: boolean } | null | undefined) ?? null);
</script>

<svelte:head>
	<title>Not for this account · Brand studio</title>
</svelte:head>

<Shell {mode} {user}>
	<section class="grid gap-2">
		<p class="eyebrow text-muted-foreground">{page.status === 403 ? 'Team only' : `Error ${page.status}`}</p>
		<h1 class="heading text-3xl tracking-tight">{page.status === 403 ? 'This page is not for this account' : 'Something went wrong'}</h1>
		<p class="text-muted-foreground">{page.error?.message}</p>
	</section>
	<div class="flex flex-wrap gap-3">
		<Button href={withParams(page.url, '/account', { next: null })}>Your account</Button>
		<Button variant="ghost" href={withParams(page.url, '/start', { next: null })}>Back to the start</Button>
	</div>
</Shell>
