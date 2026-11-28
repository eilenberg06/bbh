<script lang="ts">
	import BadgeCheck from '@lucide/svelte/icons/badge-check';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import Check from '@lucide/svelte/icons/check';
	import Download from '@lucide/svelte/icons/download';
	import Plug from '@lucide/svelte/icons/plug';
	import { page } from '$app/state';
	import { at } from '#lib/at.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { isComplete, readyToSignOff, workLeft } from '#lib/gates.ts';
	import { VIEW_NAMES } from '#lib/studio.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { entryView, gateEntries, serverName } from './shell/frame.ts';

	/**
	 * The end of the way: what is complete and what is not, gate by gate, the sign-off (a person
	 * confirms the whole design system; `publish_brand`), which opens once nothing but the sign-off
	 * is left, and the ways out: the brand kit, the downloads, and the address of the MCP server
	 * that coding agents build with.
	 */
	let { studio }: { studio: Studio } = $props();

	const draft = $derived(studio.state.draft);
	const entries = $derived(gateEntries(studio.state));
	const complete = $derived(isComplete(studio.state.gates));
	const ready = $derived(readyToSignOff(studio.state.gates));
	/**
	 * What each gate has left of its own: not the sign-off itself, and not what an earlier gate
	 * already lists (the sign-off looks at every finding, so it would repeat them all).
	 */
	const own = $derived.by(() => {
		const said = new Set<string>();
		return entries.map((entry) => {
			const lines = workLeft(entry).filter((line) => !said.has(line));
			for (const line of lines) said.add(line);
			return lines;
		});
	});
	const open = $derived(entries.filter((entry) => own[entry.index].length > 0));
	const mcp = $derived(`${page.url.origin}${at('/mcp/build')}`);
	const command = $derived(`claude mcp add --transport http ${serverName(draft)} ${mcp}`);
	const busy = $derived(studio.isBusy('publish_brand') || studio.isBusy('unpublish_brand'));

	const date = (iso: string) => {
		const when = new Date(iso);
		return Number.isNaN(when.getTime()) ? iso : when.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
	};

	const WAYS = [
		{ path: '/kit', title: 'The brand kit', note: 'The whole brand as a website to share: colours, type, logo, voice, components.', icon: BookOpen },
		{ path: '/kit/downloads', title: 'Downloads', note: 'Tokens, themes, components for React, Svelte and Vue, the logo pack, the guidelines.', icon: Download },
		{ path: '/kit/ai', title: 'Build with AI', note: 'How to connect Claude and other agents, with prompts to start from.', icon: Plug }
	] as const;
</script>

{#if !draft}
	<section class="grid gap-3 rounded-lg border border-dashed p-6">
		<h1 class="heading text-2xl">Nothing to finish yet</h1>
		<p class="max-w-prose text-sm text-muted-foreground">
			The finish is where the design system is released and handed over. Start with what the brand already has, or with an idea.
		</p>
		<div><Button onclick={() => studio.go('collect')}>Start collecting</Button></div>
	</section>
{:else}
	<div class="grid gap-8">
		<section class="grid gap-4">
			<div class="grid gap-2">
				<h1 class="heading text-2xl sm:text-3xl">
					{#if draft.published && complete}
						{draft.name} is signed off
					{:else if draft.published}
						{draft.name} has changed since it was signed off
					{:else if ready}
						{draft.name} is ready to sign off
					{:else}
						{open.length === 1 ? 'One gate is' : `${open.length} gates are`} still open
					{/if}
				</h1>
				<p class="max-w-prose text-muted-foreground">
					{#if draft.published && complete}
						Signed off on {date(draft.published.at)}. The kit is public, and the kit and the build server no longer call it a draft.
					{:else if draft.published}
						Signed off on {date(draft.published.at)}, but since then something was changed or found that holds a gate. Settle it below,
						or take the sign-off back while you work on it.
					{:else if ready}
						Everything up to the sign-off is passed. Look at the whole design system once more (the kit shows all of it); when it is
						right, sign it off. Then the kit is public and the server for building with it is out of draft.
					{:else}
						The sign-off opens once every gate before it is passed. Until then the kit shows the design system as a draft.
					{/if}
				</p>
			</div>

			<div class="flex items-center gap-3" role="progressbar" aria-label="Complete" aria-valuemin={0} aria-valuemax={100} aria-valuenow={studio.state.completeness}>
				<span class="h-2 flex-1 overflow-hidden rounded-full bg-muted">
					<span class="block h-full rounded-full bg-primary transition-all" style:width="{studio.state.completeness}%"></span>
				</span>
				<span class="text-sm tabular-nums">{studio.state.completeness}%</span>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				{#if draft.published}
					<Button variant="outline" disabled={busy} onclick={() => studio.act('unpublish_brand')}>Take the sign-off back</Button>
					<span class="text-sm text-muted-foreground">The brand is a draft again until it is signed off anew.</span>
				{:else}
					<Button disabled={!ready || busy} onclick={() => studio.act('publish_brand')}>
						<BadgeCheck aria-hidden="true" />{studio.isBusy('publish_brand') ? 'Signing off…' : 'Sign off the design system'}
					</Button>
					<span class="text-sm text-muted-foreground">
						{ready ? 'You confirm the whole design system; the kit becomes public.' : 'Opens when every gate before the sign-off is passed.'}
					</span>
				{/if}
			</div>
		</section>

		<section class="grid gap-3" aria-labelledby="finish-gates">
			<h2 id="finish-gates" class="heading text-lg">Gate by gate</h2>
			<!-- One compact row per gate, so a dozen and more stay easy to scan. -->
			<ol class="grid divide-y rounded-lg border bg-card text-card-foreground shadow-sm">
				{#each entries as entry (entry.gate.id)}
					{@const left = own[entry.index]}
					{@const waiting = !entry.passed && !entry.reached && entry.missing.length === 0}
					{@const view = entryView(studio.state, entry)}
					<li class="grid gap-1.5 px-4 py-2.5">
						<div class="flex min-h-8 items-center gap-3">
							<span
								class={[
									'inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[0.6875rem] font-semibold tabular-nums',
									entry.passed ? 'bg-primary text-primary-foreground' : waiting ? 'border border-primary text-primary' : 'border text-muted-foreground'
								]}
							>
								{#if entry.passed || waiting}<Check class="size-3" aria-hidden="true" />{:else}{entry.index + 1}{/if}
							</span>
							<p class="min-w-0 flex-1 truncate text-sm font-medium">{entry.gate.title}</p>
							{#if entry.passed}
								<Badge variant="secondary">Passed</Badge>
							{:else if waiting}
								<Badge variant="outline">Done, waits</Badge>
							{:else if !left.length}
								<Badge variant="outline">{ready ? 'Ready' : 'Later'}</Badge>
							{:else if !entry.reached}
								<Badge variant="outline">Later</Badge>
							{:else if view !== 'finish'}
								<Button size="sm" variant="outline" onclick={() => studio.go(view)}>Go to {VIEW_NAMES[view]}</Button>
							{/if}
						</div>
						{#if left.length}
							<ul class="grid list-disc gap-0.5 ps-12 text-sm text-muted-foreground">
								{#each left.slice(0, 4) as line, i (i)}<li class="break-words">{line}</li>{/each}
								{#if left.length > 4}<li class="list-none">and {left.length - 4} more</li>{/if}
							</ul>
						{/if}
					</li>
				{/each}
			</ol>
		</section>

		<section class="grid gap-3" aria-labelledby="finish-ways">
			<h2 id="finish-ways" class="heading text-lg">Take it with you</h2>
			{#if !draft.published}
				<p class="text-sm text-muted-foreground">All of this works already; it says "draft" until the design system is signed off.</p>
			{/if}
			<div class="grid gap-3 sm:grid-cols-3">
				{#each WAYS as way (way.path)}
					<a
						href={at(way.path)}
						class="group grid content-start gap-2 rounded-lg border bg-card p-4 text-card-foreground shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground"
					>
						<way.icon class="size-5 text-primary" aria-hidden="true" />
						<span class="heading">{way.title}</span>
						<span class="text-sm text-muted-foreground">{way.note}</span>
					</a>
				{/each}
			</div>

			<div class="grid gap-3 rounded-lg border bg-card p-4 text-card-foreground shadow-sm">
				<div class="grid gap-1">
					<p class="heading">The MCP server for building</p>
					<p class="text-sm text-muted-foreground">
						Coding agents connect here to build with {draft.name}: the tokens, the components, the logo and the voice.
					</p>
				</div>
				<div class="flex min-w-0 items-center gap-2">
					<code class="min-w-0 flex-1 truncate rounded-md bg-muted px-2.5 py-1.5 font-mono text-sm">{mcp}</code>
					<CopyButton text={mcp} />
				</div>
				<div class="grid gap-1">
					<p class="text-xs text-muted-foreground">In Claude Code</p>
					<div class="flex min-w-0 items-center gap-2">
						<code class="min-w-0 flex-1 overflow-x-auto rounded-md bg-muted px-2.5 py-1.5 font-mono text-xs whitespace-nowrap">{command}</code>
						<CopyButton text={command} />
					</div>
				</div>
			</div>
		</section>
	</div>
{/if}
