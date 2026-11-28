<script lang="ts">
	import BookOpen from '@lucide/svelte/icons/book-open';
	import Check from '@lucide/svelte/icons/check';
	import Download from '@lucide/svelte/icons/download';
	import Plug from '@lucide/svelte/icons/plug';
	import { page } from '$app/state';
	import { at } from '#lib/at.ts';
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { VIEW_NAMES } from '#lib/studio.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import { entryView, gateEntries, serverName } from './shell/frame.ts';

	/**
	 * The end of the way: what is complete and what is not, gate by gate, publishing the design
	 * system once every gate is passed, and the ways out: the brand kit, the downloads, and the
	 * address of the MCP server that coding agents build with.
	 */
	let { studio }: { studio: Studio } = $props();

	const draft = $derived(studio.state.draft);
	const entries = $derived(gateEntries(studio.state));
	const complete = $derived(studio.state.gates.length > 0 && studio.state.gates.every((gate) => gate.passed));
	const open = $derived(entries.filter((entry) => !entry.passed));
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
					{#if draft.published}
						{draft.name} is published
					{:else if complete}
						{draft.name} is complete
					{:else}
						{open.length === 1 ? 'One gate is' : `${open.length} gates are`} still open
					{/if}
				</h1>
				<p class="max-w-prose text-muted-foreground">
					{#if draft.published}
						Released on {date(draft.published.at)}. The kit and the build server no longer call it a draft.
					{:else if complete}
						Every gate is passed. Publish it, and the kit and the server for building with it stop calling it a draft.
					{:else}
						The design system can be published once every gate is passed. Until then the kit shows it as a draft.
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
					<Button variant="outline" disabled={busy} onclick={() => studio.act('unpublish_brand')}>Back to draft</Button>
				{:else}
					<Button disabled={!complete || busy} onclick={() => studio.act('publish_brand')}>
						{studio.isBusy('publish_brand') ? 'Publishing…' : 'Publish the design system'}
					</Button>
					{#if !complete}<span class="text-sm text-muted-foreground">Opens when every gate below is passed.</span>{/if}
				{/if}
			</div>
		</section>

		<section class="grid gap-3" aria-labelledby="finish-gates">
			<h2 id="finish-gates" class="heading text-lg">Gate by gate</h2>
			<ol class="grid gap-2">
				{#each entries as entry (entry.gate.id)}
					<li class="grid gap-2 rounded-lg border bg-card p-4 text-card-foreground shadow-sm">
						<div class="flex items-center gap-3">
							<span
								class={[
									'inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
									entry.passed ? 'bg-primary text-primary-foreground' : 'border text-muted-foreground'
								]}
							>
								{#if entry.passed}<Check class="size-3.5" aria-hidden="true" />{:else}{entry.index + 1}{/if}
							</span>
							<p class="heading min-w-0 flex-1 truncate">{entry.gate.title}</p>
							{#if entry.passed}
								<Badge variant="secondary">Passed</Badge>
							{:else if !entry.reached}
								<Badge variant="outline">Later</Badge>
							{:else}
								<Button size="sm" variant="outline" onclick={() => studio.go(entryView(studio.state, entry))}>
									Go to {VIEW_NAMES[entryView(studio.state, entry)]}
								</Button>
							{/if}
						</div>
						{#if !entry.passed && entry.missing.length}
							<ul class="grid list-disc gap-0.5 ps-12 text-sm text-muted-foreground">
								{#each entry.missing as line, i (i)}<li class="break-words">{line}</li>{/each}
							</ul>
						{:else if !entry.passed && !entry.reached}
							<p class="ps-9 text-sm text-muted-foreground">Comes after {entries[entry.index - 1]?.gate.title}.</p>
						{/if}
					</li>
				{/each}
			</ol>
		</section>

		<section class="grid gap-3" aria-labelledby="finish-ways">
			<h2 id="finish-ways" class="heading text-lg">Take it with you</h2>
			{#if !draft.published}
				<p class="text-sm text-muted-foreground">All of this works already; it says "draft" until the design system is published.</p>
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
