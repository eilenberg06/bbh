<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { slugify } from '#lib/brands.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import Field from '../account/Field.svelte';
	import Notice from '../account/Notice.svelte';
	import Shell from '../account/Shell.svelte';
	import { actionOf } from '../account/forms.ts';
	import type { PageProps } from './$types';

	/**
	 * A new brand: its name, and the address made from it, which the person may change. With
	 * script, the address follows the name until it is edited; without, an empty address is made
	 * from the name on the server. Refusals come back next to their field.
	 */
	let { data, form }: PageProps = $props();

	// svelte-ignore state_referenced_locally
	let name = $state(form?.name ?? '');
	// svelte-ignore state_referenced_locally
	let slug = $state(form?.slug ?? '');
	// svelte-ignore state_referenced_locally
	let edited = $state(Boolean(form?.slug));
	let busy = $state(false);

	// A name with nothing for an address in it ("!") suggests nothing: the server says what is missing.
	const suggested = $derived(slugify(name) !== 'brand' || /brand/i.test(name) ? slugify(name) : '');
	const shown = $derived(edited ? slug : suggested);
	const errorOf = (field: string) => (form?.field === field ? form.message : undefined);

	const submit = () => {
		busy = true;
		return async ({ update }: { update: (options?: { reset?: boolean }) => Promise<void> }) => {
			await update({ reset: false });
			busy = false;
		};
	};
</script>

<svelte:head>
	<title>A new brand · Brand studio</title>
</svelte:head>

<Shell mode={data.mode} user={data.user}>
	<section class="grid gap-2">
		<p class="eyebrow text-muted-foreground">New brand</p>
		<h1 class="heading text-3xl tracking-tight">Start a new brand</h1>
		<p class="text-muted-foreground">Its name, and the address it lives at. Next you bring what the brand already has, or just the idea.</p>
	</section>

	<div class="rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6">
		<form method="POST" action={actionOf(page.url, 'create')} class="grid gap-4" use:enhance={submit}>
			{#if errorOf('form')}
				<Notice>{errorOf('form')}</Notice>
			{/if}
			<Field
				id="name"
				name="name"
				label="Name"
				autocomplete="organization"
				required
				maxlength={80}
				value={name}
				oninput={(event) => (name = event.currentTarget.value)}
				error={errorOf('name')}
				hint="A working name is fine; it can change later without changing the address."
			/>
			<Field
				id="slug"
				name="slug"
				label="Address"
				autocomplete="off"
				spellcheck={false}
				maxlength={40}
				value={shown}
				placeholder={suggested || 'made from the name'}
				oninput={(event) => {
					slug = event.currentTarget.value;
					edited = true;
				}}
				error={errorOf('slug')}
				hint={shown
					? `The brand will be at /b/${shown}. Lower-case letters, digits and dashes; it can be changed later, and old addresses keep working.`
					: 'Made from the name when left empty. Lower-case letters, digits and dashes.'}
			/>
			<Button type="submit" disabled={busy} class="w-full sm:w-fit">Make the brand</Button>
		</form>
	</div>
</Shell>
