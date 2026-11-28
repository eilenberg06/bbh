<script lang="ts">
	import { at } from '#lib/at.ts';
	import type { Finding } from '#lib/audit.ts';
	import { openThings, signOffReady, things, type GateSummary } from './nav.ts';

	/**
	 * The line above every kit page while the design system is not signed off, for the brand's own
	 * team: how much is still open, what it is, and where to settle it. Once nothing but the
	 * sign-off is left it says so; once signed off it is gone, so partners see only the brand. A
	 * brand that was signed off and has changed since says that.
	 *
	 * `gates` lists what each gate needs besides the sign-off, so all of them empty means ready.
	 */
	let {
		findings,
		gates,
		complete,
		published
	}: { findings: Finding[]; gates: GateSummary[]; complete: boolean; published: { at: string } | null } = $props();

	const open = $derived(openThings(findings, gates));
	const ready = $derived(signOffReady(gates, published));
	const SHOWN = 6;
	const named = $derived([...open.blocking.map((finding) => finding.title), ...open.other]);
</script>

{#if !complete && !ready}
	<div class="no-print border-b border-border bg-secondary text-secondary-foreground" role="note" aria-label="Draft">
		<div class="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-sm sm:px-8 lg:px-12">
			<p class="min-w-0 flex-1">
				<span class="font-medium">{published ? 'Changed since it was signed off' : 'Draft'}:</span>
				{#if open.count}
					{things(open.count)} still open.
				{:else}
					not every step is finished yet.
				{/if}
			</p>
			<a
				class="shrink-0 font-medium underline decoration-current/40 underline-offset-4 transition-colors hover:decoration-current focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
				href={at('/studio?view=review')}>{open.count ? `Settle ${open.count === 1 ? 'it' : 'them'} in the studio` : 'Open the studio'}</a
			>
			{#if named.length}
				<details class="w-full text-secondary-foreground/80">
					<summary class="w-fit cursor-pointer rounded-sm select-none hover:text-secondary-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
						What is open
					</summary>
					<ul class="mt-2 grid list-disc gap-1 ps-5 pb-1">
						{#each named.slice(0, SHOWN) as title, i (i)}
							<li>{title}</li>
						{/each}
						{#if named.length > SHOWN}<li class="list-none">And {named.length - SHOWN} more.</li>{/if}
					</ul>
					{#if open.remarks}
						<p class="pb-1">Besides these, {open.remarks} {open.remarks === 1 ? 'suggestion is' : 'suggestions are'} worth a look; {open.remarks === 1 ? 'it blocks' : 'they block'} nothing.</p>
					{/if}
				</details>
			{/if}
		</div>
	</div>
{:else if ready}
	<div class="no-print border-b border-border bg-secondary text-secondary-foreground" role="note" aria-label="Ready to sign off">
		<div class="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-sm sm:px-8 lg:px-12">
			<p class="min-w-0 flex-1">
				<span class="font-medium">Draft, ready to sign off:</span> nothing is open. Once a person has looked it over and signed it off, the kit is public and this line goes away.
			</p>
			<a
				class="shrink-0 font-medium underline decoration-current/40 underline-offset-4 transition-colors hover:decoration-current focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
				href={at('/studio?view=finish')}>Sign it off in the studio</a
			>
		</div>
	</div>
{/if}
