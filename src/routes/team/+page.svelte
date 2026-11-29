<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import CopyField from '#lib/components/front/CopyField.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import Field from '../account/Field.svelte';
	import Notice from '../account/Notice.svelte';
	import Shell from '../account/Shell.svelte';
	import { actionOf, withParams } from '../account/forms.ts';
	import type { PageProps } from './$types';

	/**
	 * A brand's team page: its people, inviting a colleague, the two MCP addresses, the brand's own
	 * address and its state. Plain forms: everything works without script, and renewing a key asks
	 * once more before it happens.
	 */
	let { data, form }: PageProps = $props();

	const prefix = $derived(`/b/${data.brand.slug}`);
	// Links inside this brand keep the mode; `page.url` is already under the brand's prefix.
	const inBrand = (path: string) => withParams(page.url, `${prefix}${path}`, { moved: null });
	const here = $derived(withParams(page.url, page.url.pathname, { moved: null }));
	// Forms post to this page without the one-off `moved` note, so it does not show again after a post.
	const action = (name: string) =>
		actionOf({ pathname: page.url.pathname, searchParams: new URLSearchParams([...page.url.searchParams].filter(([key]) => key !== 'moved')) }, name);

	const is = <A extends string>(name: A) => (form && 'action' in form && form.action === name ? form : null);
	const removed = $derived(is('remove'));
	const invited = $derived(is('invite'));
	const revoked = $derived(is('revoke'));
	const renewing = $derived(is('renew'));
	const slugged = $derived(is('slug'));
	const lastOne = $derived(data.members.length <= 1);

	const MCP = [
		{
			kind: 'edit',
			title: 'MCP for working on the brand',
			what: 'Every tool: Claude can read the brand and change it, as one of its people.'
		},
		{
			kind: 'build',
			title: 'MCP for building with the brand',
			what: 'Read-only: tokens, components and rules for building with the brand. It cannot change anything.'
		}
	] as const;

	let busy = $state(false);
	const submit = () => {
		busy = true;
		return async ({ update }: { update: (options?: { reset?: boolean }) => Promise<void> }) => {
			await update();
			busy = false;
			moveFocus();
		};
	};

	/**
	 * Renewing a key in place: the question that appears takes the focus ("Yes, renew it"), and once
	 * it is answered the focus goes back to that key's Renew button, instead of falling to the page.
	 */
	async function moveFocus() {
		await tick();
		const target =
			renewing && 'confirm' in renewing ? `renew-yes-${renewing.confirm}` : renewing && 'renewed' in renewing ? `renew-${renewing.renewed}` : null;
		if (target) document.getElementById(target)?.focus();
	}

	async function keep(event: MouseEvent, kind: string) {
		event.preventDefault();
		await goto(here, { replace: true, reset: false });
		await tick();
		document.getElementById(`renew-${kind}`)?.focus();
	}
</script>

<svelte:head>
	<title>Team · {data.brand.name}</title>
</svelte:head>

<Shell mode={data.mode} user={data.user} width="wide">
	<section class="grid gap-3">
		<p class="eyebrow text-muted-foreground">Team</p>
		<h1 class="heading text-3xl tracking-tight break-words">{data.brand.name}</h1>
		<div class="flex flex-wrap items-center gap-2">
			<Badge variant={data.brand.signedOff ? 'default' : 'outline'}>{data.brand.signedOff ? 'Signed off' : 'Draft'}</Badge>
			<Badge variant="outline">{data.brand.signedOff ? 'Brand kit is public' : 'Not public'}</Badge>
			<p class="text-sm text-muted-foreground">
				{#if data.brand.signedOff}
					Signed off {data.brand.signedOff}: anyone with the address can open the brand kit and its exports.
				{:else if data.brand.started}
					Only the people below and our team can open it, until someone signs it off in the studio.
				{:else}
					Not started yet. Only the people below and our team can open it.
				{/if}
			</p>
		</div>
		<div class="flex flex-wrap gap-2">
			{#if data.brand.started}
				<Button size="sm" href={inBrand('/studio')}>Open the studio<ArrowRight /></Button>
				<Button size="sm" variant="outline" href={inBrand('/kit')}>Brand kit</Button>
			{:else}
				<Button size="sm" href={inBrand('/start')}>Start the brand<ArrowRight /></Button>
			{/if}
		</div>
	</section>

	{#if page.url.searchParams.get('moved')}
		<Notice tone="done">The brand is now at {prefix}. Old addresses keep leading here.</Notice>
	{/if}

	<div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
		<section
			class="grid min-w-0 gap-5 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6"
			aria-labelledby="people-title"
		>
			<div class="grid gap-1">
				<h2 id="people-title" class="heading text-xl">People</h2>
				<p class="text-sm text-muted-foreground">Everyone here can change everything in the brand and invite others.</p>
			</div>
			{#if removed && 'message' in removed}
				<Notice>{removed.message}</Notice>
			{:else if removed && 'done' in removed}
				<Notice tone="done">{removed.done}</Notice>
			{/if}
			{#if data.members.length}
				<ul class="grid divide-y divide-border rounded-lg border-(length:--border-width) border-border">
					{#each data.members as member (member.accountId)}
						<li class="flex flex-wrap items-center gap-3 p-3">
							<div class="grid min-w-0 flex-1 gap-0.5">
								<p class="flex flex-wrap items-center gap-2 text-sm font-medium">
									<span class="break-all">{member.email}</span>
									{#if member.you}<Badge variant="outline">You</Badge>{/if}
								</p>
								<p class="text-xs text-muted-foreground">Since {member.since}{member.by ? `, invited by ${member.by}` : ''}</p>
							</div>
							<form method="POST" action={action('remove')} use:enhance={submit}>
								<input type="hidden" name="account" value={member.accountId} />
								<Button type="submit" variant="outline" size="sm" disabled={busy || lastOne} aria-describedby={lastOne ? 'last-one' : undefined}>
									{member.you ? 'Leave' : 'Remove'}<span class="sr-only"> {member.email}</span>
								</Button>
							</form>
						</li>
					{/each}
				</ul>
				{#if lastOne}
					<p id="last-one" class="text-xs text-muted-foreground">
						The last person cannot be removed: a brand without people could only be opened by our team. Invite someone else first.
					</p>
				{/if}
			{:else}
				<p class="text-sm text-muted-foreground">Nobody belongs to this brand yet. Invite its owner below.</p>
			{/if}
		</section>

		<section
			class="grid min-w-0 gap-5 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6"
			aria-labelledby="invite-title"
		>
			<div class="grid gap-1">
				<h2 id="invite-title" class="heading text-xl">Invite a colleague</h2>
				<p class="text-sm text-muted-foreground">
					The link works once, for 14 days. Someone new makes an account with it; someone with an account joins with it. Bind it to
					an email so only that person can use it.
				</p>
			</div>
			{#if invited && 'link' in invited}
				<div class="grid gap-2 rounded-lg border-(length:--border-width) border-border bg-muted p-3" role="status">
					<p class="text-sm font-medium">
						New invite{invited.for ? ` for ${invited.for}` : ''}. Copy the link now: it is shown only this once.
					</p>
					<CopyField id="invite-link" label="Invite link" value={invited.link ?? ''} copyLabel="Copy link" />
				</div>
			{/if}
			{#if revoked && 'message' in revoked}
				<Notice>{revoked.message}</Notice>
			{:else if revoked && 'done' in revoked}
				<Notice tone="done">{revoked.done}</Notice>
			{/if}
			<form method="POST" action={action('invite')} class="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" use:enhance={submit}>
				<Field
					id="invite-email"
					name="email"
					type="email"
					label="For (optional)"
					placeholder="name@example.com"
					autocomplete="off"
					value={invited && 'email' in invited ? invited.email : ''}
					error={invited && 'field' in invited ? invited.message : undefined}
				/>
				<Button type="submit" disabled={busy} class="sm:mt-6">Make an invite</Button>
			</form>
			{#if data.invites.length}
				<div class="grid gap-2">
					<h3 class="text-sm font-medium">Open invites</h3>
					<ul class="grid divide-y divide-border rounded-lg border-(length:--border-width) border-border">
						{#each data.invites as invite (invite.id)}
							<li class="flex flex-wrap items-center gap-3 p-3">
								<div class="grid min-w-0 flex-1 gap-0.5">
									<p class="text-sm font-medium break-all">{invite.email ?? 'Anyone with the link'}</p>
									<p class="text-xs text-muted-foreground">Made {invite.made} by {invite.by}, open until {invite.until}</p>
								</div>
								<form method="POST" action={action('revoke')} use:enhance={submit}>
									<input type="hidden" name="invite" value={invite.id} />
									<Button type="submit" variant="outline" size="sm" disabled={busy}>
										Withdraw<span class="sr-only"> the invite {invite.email ? `for ${invite.email}` : 'for anyone'}</span>
									</Button>
								</form>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
		</section>
	</div>

	<section
		class="grid min-w-0 gap-5 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6"
		aria-labelledby="mcp-title"
	>
		<div class="grid gap-1">
			<h2 id="mcp-title" class="heading text-xl">MCP addresses</h2>
			<p class="text-sm text-muted-foreground">
				Add one to Claude, Claude Code or any MCP client as a server. Each address is a secret: whoever has it can use it, without
				signing in. Renew it when it was shared too widely.
			</p>
		</div>
		{#if renewing && 'message' in renewing}
			<Notice>{renewing.message}</Notice>
		{/if}
		<ul class="grid gap-5">
			{#each MCP as { kind, title, what } (kind)}
				<li class="grid min-w-0 gap-2 border-t border-border pt-5 first:border-t-0 first:pt-0">
					<h3 class="text-sm font-medium" id="mcp-{kind}-title">{title}</h3>
					<p class="text-sm text-muted-foreground">{what}</p>
					<CopyField id="mcp-{kind}" label={title} value={data.mcp[kind]} copyLabel="Copy address" />
					{#if renewing && 'renewed' in renewing && renewing.renewed === kind}
						<Notice tone="done">This address is new. The old one no longer works: give the new one to every client that used it.</Notice>
					{/if}
					{#if renewing && 'confirm' in renewing && renewing.confirm === kind}
						<div class="grid gap-3 rounded-lg border-(length:--border-width) border-destructive/40 bg-destructive/5 p-3" role="alert">
							<p class="text-sm">
								Renew this address? Every client that uses the old one stops working at once, until it is given the new one.
							</p>
							<div class="flex flex-wrap gap-2">
								<form method="POST" action={action('renew')} use:enhance={submit}>
									<input type="hidden" name="kind" value={kind} />
									<input type="hidden" name="confirm" value="yes" />
									<Button id="renew-yes-{kind}" type="submit" variant="destructive" size="sm" disabled={busy}>Yes, renew it</Button>
								</form>
								<Button variant="ghost" size="sm" href={here} onclick={(event: MouseEvent) => keep(event, kind)}>Keep the address</Button>
							</div>
						</div>
					{:else}
						<form method="POST" action={action('renew')} use:enhance={submit}>
							<input type="hidden" name="kind" value={kind} />
							<Button id="renew-{kind}" type="submit" variant="outline" size="sm" disabled={busy}>
								Renew<span class="sr-only"> the address: {title}</span>
							</Button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	</section>

	<section
		class="grid min-w-0 gap-5 rounded-xl border-(length:--border-width) border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6"
		aria-labelledby="address-title"
	>
		<div class="grid gap-1">
			<h2 id="address-title" class="heading text-xl">The brand’s address</h2>
			<p class="text-sm text-muted-foreground">
				Where the studio, the brand kit and the exports live. Changing it keeps the old addresses working: they lead on to the new
				one, and installed themes and MCP clients go on as before.
			</p>
		</div>
		<CopyField id="brand-address" label="The brand’s address" value={data.brand.address} copyLabel="Copy address" />
		{#if slugged && 'done' in slugged}
			<Notice tone="info">{slugged.done}</Notice>
		{/if}
		<form method="POST" action={action('slug')} class="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" use:enhance={submit}>
			<Field
				id="slug"
				name="slug"
				label="New address"
				autocomplete="off"
				spellcheck={false}
				maxlength={40}
				required
				value={slugged && 'slug' in slugged ? slugged.slug : data.brand.slug}
				error={slugged && 'field' in slugged ? slugged.message : undefined}
				hint="Lower-case letters, digits and dashes, 2 to 40 long."
			/>
			<Button type="submit" variant="outline" disabled={busy} class="sm:mt-6">Change the address</Button>
		</form>
		{#if data.brand.formerSlugs.length}
			<p class="text-sm text-muted-foreground">
				Old addresses that still lead here:
				{#each data.brand.formerSlugs as former, i (former)}<span class="font-mono text-xs text-foreground">/b/{former}</span>{i <
					data.brand.formerSlugs.length - 1
						? ', '
						: ''}{/each}
			</p>
		{/if}
	</section>
</Shell>
