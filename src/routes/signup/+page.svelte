<script lang="ts">
	import { enhance, type ActionResult } from '$app/forms';
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.ts';
	import Field from '../account/Field.svelte';
	import Notice from '../account/Notice.svelte';
	import Shell from '../account/Shell.svelte';
	import { actionOf, loadsAfresh, withParams } from '../account/forms.ts';
	import type { PageProps } from './$types';

	/**
	 * A new account, by invite. With a valid invite link: the form. Without one: what to do to get
	 * one, and, folded away, the same form for our team's own first account (emails on the team list
	 * need no invite). Plain forms that work without script.
	 */
	let { data, form }: PageProps = $props();

	let busy = $state(false);
	const submit = () => {
		busy = true;
		return async ({ result, update }: { result: ActionResult; update: () => Promise<void> }) => {
			// The voice page has a look of its own: reached in place, it would keep this page's stylesheet.
			if (result.type === 'redirect' && loadsAfresh(result.location)) return window.location.assign(result.location);
			await update();
			busy = false;
		};
	};

	const errorOf = (field: string) => (form?.field === field ? form.message : undefined);
	const signIn = $derived(withParams(page.url, '/signin', { invite: null }));
</script>

<svelte:head>
	<title>Create an account · Brand studio</title>
</svelte:head>

{#snippet accountForm(boundEmail: string | null)}
	<form method="POST" action={actionOf(page.url, 'create')} class="grid gap-4" use:enhance={submit}>
		{#if errorOf('form')}
			<Notice>{errorOf('form')}</Notice>
		{/if}
		<Field
			id="email"
			name="email"
			type="email"
			label="Email"
			autocomplete="username"
			required
			readonly={boundEmail !== null}
			value={boundEmail ?? form?.email ?? ''}
			error={errorOf('email')}
			hint={boundEmail ? 'This invite is for this address.' : undefined}
		/>
		<Field
			id="password"
			name="password"
			type="password"
			label="Password"
			autocomplete="new-password"
			required
			minlength={10}
			error={errorOf('password')}
			hint="At least 10 characters. A few words in a row are easy to remember and hard to guess."
		/>
		<Field id="repeat" name="repeat" type="password" label="Password again" autocomplete="new-password" required error={errorOf('repeat')} />
		<Button type="submit" disabled={busy} class="w-full">Create account</Button>
	</form>
{/snippet}

<Shell mode={data.mode} user={data.user}>
	<section class="grid gap-2">
		<h1 class="heading text-3xl tracking-tight">Create an account</h1>
		<p class="text-muted-foreground">
			{data.invite.valid ? `You were invited. The invite is valid until ${data.invite.until}.` : 'Accounts are by invitation.'}
			Already have one? <a href={signIn} class="font-medium text-foreground underline underline-offset-4">Sign in</a>.
		</p>
	</section>

	{#if data.invite.valid}
		<div class="rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6">
			{@render accountForm(data.invite.email)}
		</div>
	{:else}
		{#if data.invite.given}
			<Notice>{data.invite.reason}</Notice>
		{:else}
			<Notice tone="info">{data.invite.reason}</Notice>
		{/if}

		<details
			class="group rounded-xl border-(length:--border-width) border-border bg-card text-card-foreground shadow-sm"
			{...form ? { open: true } : {}}
		>
			<summary
				class="cursor-pointer list-none rounded-xl p-5 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-6"
			>
				On our team? Make your account here.
				<span class="block pt-1 font-normal text-muted-foreground">Emails on the team list need no invite; signing in then takes a code as well.</span>
			</summary>
			<div class="border-t border-border p-5 sm:p-6">
				{@render accountForm(null)}
			</div>
		</details>
	{/if}
</Shell>
