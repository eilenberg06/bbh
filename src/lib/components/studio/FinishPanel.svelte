<script lang="ts">
	import BadgeCheck from '@lucide/svelte/icons/badge-check';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import Check from '@lucide/svelte/icons/check';
	import Download from '@lucide/svelte/icons/download';
	import Plug from '@lucide/svelte/icons/plug';
	import { at } from '#lib/at.ts';
	import { copyOf } from '#lib/components/brand/kit.ts';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { STATUS_WORDS, isComplete, readyToSignOff, workLeft } from '#lib/gates.ts';
	import { VIEW_NAMES } from '#lib/studio.ts';
	import type { Studio } from '#lib/studio/client.svelte.ts';
	import BrandPicture from './shell/BrandPicture.svelte';
	import {
		decidedButStale,
		doneWaiting,
		entryView,
		gateEntries,
		isStaleLine,
		needLine,
		quietStale,
		serverName,
		waitingOptions
	} from './shell/frame.ts';

	/**
	 * The end of the way: what is complete and what is not, gate by gate, the sign-off (a person
	 * confirms the whole design system; `publish_brand`), which opens once nothing but the sign-off
	 * is left, and the ways out: the brand kit, the downloads, and the MCP server that coding agents
	 * build with. Its address holds the brand's secret key, so it is copied on the team page, which
	 * can also renew it; this panel links there. It opens with one of the brand's own pictures and
	 * the brand's own headline, where it has them: this is the brand's page, not a form about it.
	 */
	let { studio }: { studio: Studio } = $props();

	const draft = $derived(studio.state.draft);
	/** The brand's own headline (its voice, else its purpose or idea); not its bare name, which the heading says anyway. */
	const words = $derived.by(() => {
		if (!draft) return '';
		const headline = copyOf(draft).headline.trim();
		return headline && headline !== draft.name.trim() ? headline : '';
	});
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
			// Second looks are said once, above, with the button that keeps them.
			const lines = workLeft(entry).filter((line) => !said.has(line) && !isStaleLine(line));
			for (const line of lines) said.add(line);
			return lines;
		});
	});
	const open = $derived(entries.filter((entry) => own[entry.index].length > 0));
	let confirming = $state(false);
	/** Decided steps with new options nobody picked: signing off keeps the old decision, so it is asked. */
	const pending = $derived(waitingOptions(draft));
	let signing = $state(false);
	/**
	 * Decisions marked for a second look, kept with one click. A brand that exists does not need them
	 * at all (the order is not enforced for it); for a brand from an idea they are a real question.
	 */
	const stale = $derived(draft?.stale ?? []);
	let keeping = $state(false);
	async function keepAll() {
		keeping = true;
		for (const step of stale) if (!(await studio.act('keep', { step }))) break;
		keeping = false;
	}
	async function signOff() {
		signing = false;
		await studio.act('publish_brand');
	}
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

<BrandPicture {studio} />
{#if !draft}
	<section class="grid gap-3 rounded-lg border border-dashed p-6">
		<h2 class="heading text-2xl">Nothing to finish yet</h2>
		<p class="max-w-prose text-sm text-muted-foreground">
			The finish is where the design system is released and handed over. Start with what the brand already has, or with an idea.
		</p>
		<div><Button onclick={() => studio.go('collect')}>Start collecting</Button></div>
	</section>
{:else}
	<div class="grid gap-8">
		<section class="grid gap-4">
			<div class="grid gap-2">
				{#if words}<p class="heading text-base text-muted-foreground" lang={draft.language}>{words}</p>{/if}
				<h2 class="heading text-2xl sm:text-3xl">
					{#if draft.published && complete}
						{draft.name} is signed off
					{:else if draft.published}
						{draft.name} has changed since it was signed off
					{:else if ready}
						{draft.name} is ready to sign off
					{:else}
						{open.length === 0 ? 'Nearly ready to sign off' : open.length === 1 ? 'One gate is still open' : `${open.length} gates are still open`}
					{/if}
				</h2>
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

			{#if stale.length}
				<div class="grid justify-items-start gap-2 rounded-lg bg-muted/60 p-4 text-sm">
					<p class="text-muted-foreground">
						{stale.map((step) => VIEW_NAMES[step]).join(', ')}
						{stale.length === 1 ? 'was' : 'were'} decided before an earlier step changed.
						{#if quietStale(draft)}
							{draft.name} already exists and is not held to the order, so nothing needs redoing.
						{:else}
							Look at {stale.length === 1 ? 'it' : 'them'} beside the new decision; keep what still fits, or open a step and pick again.
						{/if}
					</p>
					<Button size="sm" variant="outline" disabled={keeping || studio.isBusy()} onclick={keepAll}
						>{keeping ? 'Keeping…' : stale.length === 1 ? 'Keep it as it is' : `Keep all ${stale.length} as they are`}</Button
					>
				</div>
			{/if}

			{#if pending.length}
				<!-- New options on a decided step: the decision in the kit is still the old one until one is picked. -->
				<div class="grid gap-2 rounded-lg border border-primary bg-card p-4 text-sm text-card-foreground" role="note">
					<p class="heading">New options are waiting</p>
					<ul class="grid gap-1">
						{#each pending as entry (entry.step)}
							<li class="flex flex-wrap items-center gap-x-3 gap-y-1">
								<span
									>{VIEW_NAMES[entry.step]}: {entry.options.length} option{entry.options.length === 1 ? '' : 's'} on the table; the kit still shows
									the decision from before.</span
								>
								<Button size="sm" variant="outline" onclick={() => studio.go(entry.step)}>Pick in {VIEW_NAMES[entry.step]}</Button>
							</li>
						{/each}
					</ul>
				</div>
			{/if}

			<div class="flex flex-wrap items-center gap-2">
				{#if !draft.published && signing}
					<p class="basis-full text-sm" role="alert">
						Sign off with the decision{pending.length === 1 ? '' : 's'} from before for {pending.map((entry) => VIEW_NAMES[entry.step]).join(' and ')}? The new
						options stay unpicked.
					</p>
					<Button disabled={busy} onclick={signOff}><BadgeCheck aria-hidden="true" />Sign off as it is</Button>
					<Button variant="ghost" onclick={() => (signing = false)}>Not yet</Button>
				{:else if draft.published && confirming}
					<!-- Taking it back closes the public kit at once, for everyone who has the link: asked once more. -->
					<p class="basis-full text-sm" role="alert">
						The public kit closes at once and the brand is a draft again until it is signed off anew{complete ? '' : ', which needs every gate passed first'}.
					</p>
					<Button
						variant="destructive"
						disabled={busy}
						onclick={async () => {
							await studio.act('unpublish_brand');
							confirming = false;
						}}>{studio.isBusy('unpublish_brand') ? 'Taking it back…' : 'Take it back'}</Button
					>
					<Button variant="ghost" disabled={busy} onclick={() => (confirming = false)}>Keep it signed off</Button>
				{:else if draft.published}
					<Button variant="outline" disabled={busy} onclick={() => (confirming = true)}>Take the sign-off back</Button>
					<span class="text-sm text-muted-foreground">The brand is a draft again until it is signed off anew.</span>
				{:else}
					<Button disabled={!ready || busy} onclick={() => (pending.length ? (signing = true) : signOff())}>
						<BadgeCheck aria-hidden="true" />{studio.isBusy('publish_brand') ? 'Signing off…' : 'Sign off the design system'}
					</Button>
					<!-- Why it is closed is said in the paragraph under the heading; here only what pressing it does. -->
					{#if ready}<span class="text-sm text-muted-foreground">You confirm the whole design system; the kit becomes public.</span>{/if}
				{/if}
			</div>
		</section>

		{#snippet gatesSection()}
			<section class="grid gap-3" aria-labelledby="finish-gates">
				<h3 id="finish-gates" class="heading text-lg">Gate by gate</h3>
				<!-- One compact row per gate, so a dozen and more stay easy to scan. -->
				<ol class="grid divide-y rounded-lg border bg-card text-card-foreground shadow-sm">
					{#each entries as entry (entry.gate.id)}
						{@const left = own[entry.index]}
						{@const waiting = doneWaiting(entry)}
						{@const decided = decidedButStale(entry)}
						{@const view = entryView(studio.state, entry)}
						<li class="grid gap-1.5 px-4 py-2.5">
							<div class="flex min-h-8 items-center gap-3">
								<span
									class={[
										'inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[0.6875rem] font-semibold tabular-nums',
										entry.passed
											? 'bg-primary text-primary-foreground'
											: waiting || decided
												? 'border border-primary text-primary'
												: 'border text-muted-foreground'
									]}
								>
									{#if entry.passed || waiting || decided}<Check class="size-3" aria-hidden="true" />{:else}{entry.index + 1}{/if}
								</span>
								<p class="min-w-0 flex-1 truncate text-sm font-medium">{entry.gate.title}</p>
								{#if entry.passed && pending.some((item) => entry.views.includes(item.step))}
									<Badge variant="outline" class="border-primary">New options</Badge>
								{:else if entry.passed}
									<Badge variant="secondary">{STATUS_WORDS.passed}</Badge>
								{:else if decided}
									<Badge variant="outline">{quietStale(draft) ? 'Decided, keep?' : 'Second look'}</Badge>
								{:else if waiting}
									<Badge variant="outline">{STATUS_WORDS.ready}</Badge>
								{:else if !left.length}
									<Badge variant="outline">{ready ? 'Ready' : STATUS_WORDS.later}</Badge>
								{:else if !entry.reached}
									<Badge variant="outline">{STATUS_WORDS.later}</Badge>
								{:else if view !== 'finish'}
									<Button size="sm" variant="outline" onclick={() => studio.go(view)}>Go to {VIEW_NAMES[view]}</Button>
								{/if}
							</div>
							{#if left.length}
								<ul class="grid list-disc gap-0.5 ps-12 text-sm text-muted-foreground">
									{#each left.slice(0, 4) as line, i (i)}<li class="break-words">{needLine(line)}</li>{/each}
									{#if left.length > 4}<li class="list-none">and {left.length - 4} more</li>{/if}
								</ul>
							{/if}
						</li>
					{/each}
				</ol>
			</section>
		{/snippet}
		{#snippet waysSection()}
			<section class="grid gap-3" aria-labelledby="finish-ways">
				<h3 id="finish-ways" class="heading text-lg">Take it with you</h3>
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
					<p class="text-sm text-muted-foreground">
						Its address holds a key of {draft.name}’s own. Copy it on the team page, where it can also be renewed; in Claude Code it goes in
						<code class="font-mono text-xs">claude mcp add --transport http {serverName(draft)}</code> followed by the address.
					</p>
					<div><Button href={at('/team')} variant="outline" size="sm">Copy the address on the team page</Button></div>
				</div>
			</section>
		{/snippet}
		<!-- Once it is out, the ways out come first; before that, what is left to do. -->
		{#if draft.published && complete}
			{@render waysSection()}
			{@render gatesSection()}
		{:else}
			{@render gatesSection()}
			{@render waysSection()}
		{/if}
	</div>
{/if}
