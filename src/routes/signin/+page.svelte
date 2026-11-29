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
	 * Sign-in. Step one: email and password. For our team a second step follows: the code sent to the
	 * phone in the server's configuration. Plain forms that work without script; with it they post
	 * in place.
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

	const failed = $derived(form && 'field' in form ? form : null);
	const errorOf = (field: string) => (failed?.field === field ? failed.message : undefined);
	const resent = $derived(!!form && 'resent' in form && form.resent);
</script>

<svelte:head>
	<title>{data.step === 'code' ? 'Enter the code' : 'Sign in'} · Brand studio</title>
</svelte:head>

<Shell mode={data.mode} user={data.user}>
	{#if data.step === 'code' && data.pending}
		<section class="grid gap-2">
			<p class="eyebrow text-muted-foreground">Step 2 of 2 · Team account</p>
			<h1 class="heading text-3xl tracking-tight">Enter the code</h1>
			{#if data.pending.sent}
				<p class="text-muted-foreground">
					We sent a code to {data.pending.sentTo}.
					{data.pending.signup ? 'Enter it to finish making your team account.' : 'Enter it to finish signing in.'}
				</p>
			{:else}
				<p class="text-muted-foreground">Your password was right, but the code could not be sent yet.</p>
			{/if}
		</section>

		<div class="grid gap-5 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6">
			{#if errorOf('form')}
				<Notice>{errorOf('form')}</Notice>
			{:else if resent}
				<Notice tone="done">A new code is on its way to {data.pending.sentTo}.</Notice>
			{/if}

			{#if data.pending.sent}
				<form method="POST" action={actionOf(page.url, 'code')} class="grid gap-4" use:enhance={submit}>
					<Field
						id="code"
						name="code"
						label="Code"
						inputmode="numeric"
						autocomplete="one-time-code"
						required
						maxlength={12}
						class="text-lg tracking-[0.3em] tabular-nums"
						error={errorOf('code')}
						hint="It is valid for five minutes."
					/>
					<Button type="submit" disabled={busy} class="w-full">Confirm</Button>
				</form>
			{/if}

			<div class="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
				<form method="POST" action={actionOf(page.url, 'resend')} use:enhance={submit}>
					<Button type="submit" variant={data.pending.sent ? 'ghost' : 'default'} size="sm" disabled={busy}>
						{data.pending.sent ? 'Send a new code' : 'Send the code'}
					</Button>
				</form>
				<form method="POST" action={actionOf(page.url, 'cancel')}>
					<Button type="submit" variant="ghost" size="sm">Use another account</Button>
				</form>
			</div>
		</div>
	{:else}
		<section class="grid gap-2">
			<h1 class="heading text-3xl tracking-tight">Sign in</h1>
			<p class="text-muted-foreground">
				New here? Accounts are by invitation: open the link in your invite, or read <a
					href={withParams(page.url, '/signup')}
					class="font-medium text-foreground underline underline-offset-4">how to get one</a
				>.
			</p>
		</section>

		<form
			method="POST"
			action={actionOf(page.url, 'password')}
			class="grid gap-4 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6"
			use:enhance={submit}
		>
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
				value={failed?.email ?? ''}
				error={errorOf('email')}
			/>
			<Field id="password" name="password" type="password" label="Password" autocomplete="current-password" required error={errorOf('password')} />
			<Button type="submit" disabled={busy} class="w-full">Sign in</Button>
		</form>
	{/if}
</Shell>
