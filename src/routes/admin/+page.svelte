<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import Field from '../account/Field.svelte';
	import Notice from '../account/Notice.svelte';
	import Shell from '../account/Shell.svelte';
	import { actionOf, withParams } from '../account/forms.ts';
	import type { PageProps } from './$types';

	/** The team's page: every brand, invites, all accounts, and whether the team's own sign-in is set up. */
	let { data, form }: PageProps = $props();

	const CHANNEL = { sms: 'by text message', whatsapp: 'by WhatsApp', email: 'by email' } as const;
	const STATE = { open: 'Open', used: 'Used', expired: 'Ran out', revoked: 'Withdrawn' } as const;
	const BRAND_STATE = { 'signed off': 'Signed off', draft: 'Draft', 'not started': 'Not started' } as const;
</script>

<svelte:head>
	<title>Team · Brand studio</title>
</svelte:head>

<Shell mode={data.mode} user={data.user} width="wide">
	<section class="grid gap-2">
		<p class="eyebrow text-muted-foreground">Team</p>
		<h1 class="heading text-3xl tracking-tight">Brands, invites and accounts</h1>
		<p class="text-muted-foreground">
			{data.accounts.length} account{data.accounts.length === 1 ? '' : 's'}. Ending an account’s sessions signs it out on every device.
		</p>
	</section>

	<section class="grid gap-3" aria-labelledby="brands-title">
		<div class="grid gap-1">
			<h2 id="brands-title" class="heading text-xl">Brands</h2>
			<p class="text-sm text-muted-foreground">
				{data.brands.length} brand{data.brands.length === 1 ? '' : 's'} on this server. A brand without people is open only to our
				team: invite its owner from its team page.
			</p>
		</div>
		{#if data.brands.length}
			<ul class="grid divide-y divide-border rounded-xl border-(length:--border-width) border-border bg-card text-card-foreground shadow-sm">
				{#each data.brands as brand (brand.id)}
					<li class="grid grid-cols-1 items-center gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
						<div class="grid min-w-0 gap-1">
							<p class="flex flex-wrap items-center gap-2 font-medium">
								<span class="break-all">{brand.name}</span>
								<Badge variant={brand.state === 'signed off' ? 'default' : 'outline'}>{BRAND_STATE[brand.state]}</Badge>
							</p>
							<p class="font-mono text-xs text-muted-foreground">/b/{brand.slug}</p>
							<p class="text-xs break-all text-muted-foreground">
								{brand.members.length ? brand.members.join(', ') : 'No people yet'}
							</p>
							{#if brand.damaged}
								<p class="text-xs break-words text-foreground" role="note">
									Its meta.json could not be read at start and is kept as {brand.damaged} in the brand’s folder: its people and
									MCP keys were lost. Invite its people again from its team page.
								</p>
							{/if}
						</div>
						<dl class="grid grid-cols-2 gap-x-6 gap-y-0.5 text-sm sm:text-end">
							<dt class="eyebrow text-muted-foreground">Last change</dt>
							<dt class="eyebrow text-muted-foreground">Progress</dt>
							<dd>{brand.changed}</dd>
							<dd class="tabular-nums">{brand.progress || '–'}</dd>
						</dl>
						<div class="flex flex-wrap gap-2">
							<Button size="sm" href={withParams(page.url, `/b/${brand.slug}`)}>Open<span class="sr-only"> {brand.name}</span></Button>
							<Button size="sm" variant="outline" href={withParams(page.url, `/b/${brand.slug}/team`)}>Team<span class="sr-only"> of {brand.name}</span></Button>
						</div>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="rounded-xl border-(length:--border-width) border-dashed border-border p-6 text-sm text-muted-foreground">
				No brands yet. They appear here as people start them at /new.
			</p>
		{/if}
	</section>

	<section
		class="grid gap-5 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6"
		aria-labelledby="invites-title"
	>
		<div class="grid gap-1">
			<h2 id="invites-title" class="heading text-xl">Invites</h2>
			<p class="text-sm text-muted-foreground">Accounts are by invite only. An invite works once, for 14 days; bind it to an email so only that person can use it.</p>
		</div>
		{#if form?.action === 'invite' && 'link' in form}
			<div class="grid gap-2 rounded-lg border-(length:--border-width) border-border bg-muted p-3" role="status">
				<p class="text-sm font-medium">
					New invite{form.for ? ` for ${form.for}` : ''}. Copy the link now: it is shown only this once.
				</p>
				<div class="flex flex-wrap items-center gap-2">
					<label for="invite-link" class="sr-only">Invite link</label>
					<input
						id="invite-link"
						readonly
						value={form.link}
						class="h-8 min-w-0 flex-1 rounded-md border-(length:--border-width) border-input bg-background px-2 font-mono text-xs"
						onfocus={(e) => e.currentTarget.select()}
					/>
					<CopyButton text={form.link ?? ''} label="Copy link" />
				</div>
			</div>
		{/if}
		{#if (form?.action === 'invite' || form?.action === 'revoke') && 'message' in form}
			<Notice>{form.message}</Notice>
		{:else if form?.action === 'revoke' && 'done' in form}
			<Notice tone="done">{form.done}</Notice>
		{/if}
		<form method="POST" action={actionOf(page.url, 'invite')} class="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" use:enhance>
			<Field
				id="invite-email"
				name="email"
				type="email"
				label="For (optional)"
				placeholder="name@example.com"
				autocomplete="off"
				value={form?.action === 'invite' && 'email' in form ? form.email : ''}
				error={form?.action === 'invite' && 'field' in form ? form.message : undefined}
			/>
			<Button type="submit" class="sm:mt-6">Make an invite</Button>
		</form>
		{#if data.invites.length}
			<ul class="grid divide-y divide-border rounded-lg border-(length:--border-width) border-border">
				{#each data.invites as invite (invite.id)}
					<li class="flex flex-wrap items-center gap-3 p-3">
						<div class="grid min-w-0 flex-1 gap-0.5">
							<p class="flex flex-wrap items-center gap-2 text-sm font-medium">
								<span class="break-all">{invite.email ?? 'Anyone with the link'}</span>
								<Badge variant={invite.state === 'open' ? 'secondary' : 'outline'}>{STATE[invite.state]}</Badge>
								{#if invite.brand}<Badge variant="outline">Into /b/{invite.brand}</Badge>{/if}
							</p>
							<p class="text-xs text-muted-foreground">Made {invite.created} by {invite.by}. {invite.detail}.</p>
						</div>
						{#if invite.state === 'open'}
							<form method="POST" action={actionOf(page.url, 'revoke')} use:enhance>
								<input type="hidden" name="invite" value={invite.id} />
								<Button type="submit" variant="outline" size="sm">
									Withdraw<span class="sr-only"> the invite {invite.email ? `for ${invite.email}` : 'for anyone'}</span>
								</Button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="text-sm text-muted-foreground">No invites yet. Make one above and send its link to the person.</p>
		{/if}
	</section>

	{#if form?.action === 'end' && 'message' in form}
		<Notice>{form.message}</Notice>
	{:else if form?.action === 'end' && 'done' in form}
		<Notice tone="done">{form.done}</Notice>
	{/if}

	<section class="grid gap-3" aria-labelledby="accounts-title">
		<h2 id="accounts-title" class="sr-only">All accounts</h2>
		{#if data.accounts.length}
			<ul class="grid divide-y divide-border rounded-xl border-(length:--border-width) border-border bg-card text-card-foreground shadow-sm">
				{#each data.accounts as account (account.id)}
					<li class="grid grid-cols-1 items-center gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
						<div class="grid min-w-0 gap-1">
							<p class="flex flex-wrap items-center gap-2 font-medium">
								<span class="break-all">{account.email}</span>
								{#if account.team}<Badge variant="secondary">Team</Badge>{/if}
								{#if account.me}<Badge variant="outline">You</Badge>{/if}
							</p>
							<p class="text-xs text-muted-foreground">Made {account.created}</p>
						</div>
						<dl class="grid grid-cols-2 gap-x-6 gap-y-0.5 text-sm sm:text-end">
							<dt class="eyebrow text-muted-foreground">Last sign-in</dt>
							<dt class="eyebrow text-muted-foreground">Sessions</dt>
							<dd>{account.lastSignIn}</dd>
							<dd class="tabular-nums">{account.sessions}</dd>
						</dl>
						<form method="POST" action={actionOf(page.url, 'end')} use:enhance>
							<input type="hidden" name="account" value={account.id} />
							<Button type="submit" variant="outline" size="sm" disabled={account.sessions === 0} class="w-full sm:w-fit">
								End sessions<span class="sr-only"> of {account.email}</span>
							</Button>
						</form>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="rounded-xl border-(length:--border-width) border-dashed border-border p-6 text-sm text-muted-foreground">
				No accounts yet. They appear here as invited people sign up.
			</p>
		{/if}
	</section>

	<section
		class="grid gap-4 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6"
		aria-labelledby="setup-title"
	>
		<div class="grid gap-1">
			<h2 id="setup-title" class="heading text-xl">Team sign-in</h2>
			<p class="text-sm text-muted-foreground">
				From the server’s configuration: ADMIN_EMAILS for who is on the team, VONAGE_* for the codes.
			</p>
		</div>
		{#if data.setup.codes.ready}
			<p class="text-sm">Codes are sent {CHANNEL[data.setup.codes.channel]}.</p>
		{:else}
			<Notice>{data.setup.codes.why}</Notice>
		{/if}
		{#each data.setup.problems as problem (problem)}
			<Notice>ADMIN_EMAILS: {problem}</Notice>
		{/each}
		<ul class="grid gap-2 text-sm">
			{#each data.setup.team as member (member.email)}
				<li class="flex flex-wrap items-center gap-x-3 gap-y-1">
					<span class="font-medium break-all">{member.email}</span>
					<span class="text-muted-foreground">{member.phone}</span>
					{#if !member.hasAccount}<Badge variant="outline">No account yet</Badge>{/if}
				</li>
			{/each}
		</ul>
	</section>
</Shell>
