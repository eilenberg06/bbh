<script lang="ts">
	import Monitor from '@lucide/svelte/icons/monitor';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import Field from './Field.svelte';
	import Notice from './Notice.svelte';
	import Shell from './Shell.svelte';
	import { actionOf, withParams } from './forms.ts';
	import type { PageProps } from './$types';

	/** One's own account: the password, and the sessions that are open on other devices. */
	let { data, form }: PageProps = $props();

	let busy = $state(false);
	const submit = () => {
		busy = true;
		return async ({ update }: { update: (options?: { reset?: boolean }) => Promise<void> }) => {
			await update();
			busy = false;
		};
	};

	const failed = $derived(form && 'field' in form ? form : null);
	const errorOf = (action: string, field: string) => (failed?.action === action && failed.field === field ? failed.message : undefined);
	const done = $derived(form && 'done' in form ? form : null);
	const others = $derived(data.sessions.filter((session) => !session.current).length);
</script>

<svelte:head>
	<title>Your account · Brand studio</title>
</svelte:head>

<Shell mode={data.mode} user={data.user} width="wide">
	<section class="grid gap-2">
		<p class="eyebrow text-muted-foreground">Your account</p>
		<h1 class="heading flex flex-wrap items-center gap-3 text-3xl tracking-tight break-all">
			{data.email}
			{#if data.admin}<Badge variant="secondary">Team</Badge>{/if}
		</h1>
		<p class="text-muted-foreground">Account made {data.since}.</p>
	</section>

	<section
		class="grid gap-4 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6"
		aria-labelledby="brands-title"
	>
		<div class="flex flex-wrap items-center gap-3">
			<div class="grid gap-1">
				<h2 id="brands-title" class="heading text-xl">Your brands</h2>
				<p class="text-sm text-muted-foreground">
					{data.brands.length
						? `You belong to ${data.brands.length} brand${data.brands.length === 1 ? '' : 's'}.`
						: 'You belong to no brand yet. Start one, or ask a colleague for an invite to theirs.'}
				</p>
			</div>
			<Button variant="outline" size="sm" href={withParams(page.url, '/new')} class="ms-auto">Start a new brand</Button>
		</div>
		{#if data.brands.length}
			<ul class="grid divide-y divide-border rounded-lg border-(length:--border-width) border-border">
				{#each data.brands as brand (brand.id)}
					<li class="flex flex-wrap items-center gap-3 p-3">
						<div class="grid min-w-0 flex-1 gap-0.5">
							<p class="truncate text-sm font-medium">{brand.name}</p>
							<p class="truncate font-mono text-xs text-muted-foreground">/b/{brand.slug}</p>
						</div>
						<Button variant="outline" size="sm" href={withParams(page.url, `/b/${brand.slug}`)}>Open<span class="sr-only"> {brand.name}</span></Button>
						<Button variant="ghost" size="sm" href={withParams(page.url, `/b/${brand.slug}/team`)}>Team<span class="sr-only"> of {brand.name}</span></Button>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
		<section
			class="grid gap-5 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6"
			aria-labelledby="password-title"
		>
			<div class="grid gap-1">
				<h2 id="password-title" class="heading text-xl">Password</h2>
				<p class="text-sm text-muted-foreground">Last changed {data.passwordChanged}. A new password signs out every other device.</p>
			</div>
			{#if done?.action === 'password'}
				<Notice tone="done">
					Your password is changed.
					{done.ended ? `${done.ended} other session${done.ended === 1 ? '' : 's'} ended.` : ''}
				</Notice>
			{/if}
			<form method="POST" action={actionOf(page.url, 'password')} class="grid gap-4" use:enhance={submit}>
				<!-- For password managers: which account this new password belongs to. -->
				<input type="email" name="username" value={data.email} autocomplete="username" class="sr-only" tabindex="-1" aria-hidden="true" readonly />
				<Field
					id="current"
					name="current"
					type="password"
					label="Current password"
					autocomplete="current-password"
					required
					error={errorOf('password', 'current')}
				/>
				<Field
					id="password"
					name="password"
					type="password"
					label="New password"
					autocomplete="new-password"
					required
					minlength={10}
					error={errorOf('password', 'password')}
					hint="At least 10 characters."
				/>
				<Field
					id="repeat"
					name="repeat"
					type="password"
					label="New password again"
					autocomplete="new-password"
					required
					error={errorOf('password', 'repeat')}
				/>
				<Button type="submit" disabled={busy} class="w-full sm:w-fit">Change password</Button>
			</form>
		</section>

		<section
			class="grid gap-5 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6"
			aria-labelledby="sessions-title"
		>
			<div class="grid gap-1">
				<h2 id="sessions-title" class="heading text-xl">Where you are signed in</h2>
				<p class="text-sm text-muted-foreground">
					{others ? `This device and ${others} other${others === 1 ? '' : 's'}.` : 'Only this device.'} End any you do not recognise.
				</p>
			</div>
			{#if errorOf('end', 'form')}
				<Notice>{errorOf('end', 'form')}</Notice>
			{:else if done?.action === 'end'}
				<Notice tone="done">That session has ended.</Notice>
			{/if}
			<ul class="grid divide-y divide-border rounded-lg border-(length:--border-width) border-border">
				{#each data.sessions as session (session.id)}
					<li class="flex flex-wrap items-center gap-3 p-3">
						<Monitor class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
						<div class="grid min-w-0 flex-1 gap-0.5">
							<p class="flex flex-wrap items-center gap-2 text-sm font-medium">
								{session.device}
								{#if session.current}<Badge variant="outline">This device</Badge>{/if}
							</p>
							<p class="text-xs text-muted-foreground">
								Signed in {session.started}, last used {session.lastSeen}{session.secondFactor ? ', with a code' : ''}
							</p>
						</div>
						<form method="POST" action={actionOf(page.url, 'end')} use:enhance={submit}>
							<input type="hidden" name="session" value={session.id} />
							<Button type="submit" variant="outline" size="sm" disabled={busy}>
								{session.current ? 'Sign out' : 'End'}<span class="sr-only"> the session of {session.device}, last used {session.lastSeen}</span>
							</Button>
						</form>
					</li>
				{/each}
			</ul>
			<form method="POST" action={actionOf(page.url, 'everywhere')} class="border-t border-border pt-4">
				<Button type="submit" variant="destructive" class="w-full sm:w-fit">Sign out everywhere</Button>
			</form>
		</section>
	</div>
</Shell>
