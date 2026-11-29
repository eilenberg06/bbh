<script lang="ts">
	import { page } from '$app/state';
	import { at } from '#lib/at.ts';
</script>

<svelte:head>
	<title>{page.status} · Brand</title>
</svelte:head>

<div class="chrome light min-h-screen bg-background text-foreground">
	<main class="mx-auto max-w-[84rem] px-5 py-16 sm:px-8 sm:py-24">
		<p class="eyebrow text-muted-foreground">{page.status}</p>
		<h1 class="mt-1.5 text-2xl font-semibold tracking-tight">{page.error?.message ?? 'Something went wrong'}</h1>
		<p class="mt-4 text-[15px]">
			<a href={at('/brand')} class="font-medium underline decoration-border underline-offset-4 hover:decoration-foreground">Back to the brand</a>
		</p>
	</main>
</div>
