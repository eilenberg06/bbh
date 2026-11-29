<script lang="ts">
	import BadgeCheck from '@lucide/svelte/icons/badge-check';
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Pencil from '@lucide/svelte/icons/pencil';
	import { at } from '#lib/at.ts';
	import Backdrops from '#lib/components/studio/logo/Backdrops.svelte';
	import { imported } from '#lib/components/studio/logo/describe.ts';
	import Ideas from '#lib/components/studio/logo/Ideas.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { lookSoFar } from '#lib/look-so-far.ts';
	import type { Guide } from './guide.svelte.ts';
	import Question from './Question.svelte';

	/**
	 * The logo. `ideas`: nothing is drawn yet, so the studio's ideas are shown, each with "Draw
	 * this", and an idea of the person's own; where the server has a model, three ideas can be asked
	 * for. `drawn`: every drawing large on light, dark and the brand colour, each with the one
	 * button that makes it the brand's logo (`choose_logo`), and "Draw another" back to the ideas.
	 */
	let { guide, phase }: { guide: Guide; phase: 'ideas' | 'drawn' } = $props();

	const studio = $derived(guide.studio);
	const draft = $derived(studio.state.draft);
	const look = $derived(lookSoFar(draft, studio.state.preview?.look));
	const logos = $derived(studio.state.board.logos.filter((logo) => logo.drawn && logo.url));
	const failed = $derived(studio.state.board.logos.filter((logo) => !logo.drawn && logo.failed).at(-1));
	const chosen = $derived(draft?.chosen.logo);
	const ideas = $derived(studio.state.board.ideas.length);
	const busy = $derived(studio.isBusy());
	let more = $state(false);
	let choosing = $state<number | null>(null);

	async function choose(n: number) {
		choosing = n;
		const result = await studio.act('choose_logo', { logo: n });
		choosing = null;
		if (result) {
			studio.notice = null;
			guide.resume();
		}
	}

	const askIdeas = () =>
		draft &&
		guide.ask(
			'step:logo',
			`Please show three ideas for the logo of ${draft.name}, one of them a stylised mark. Only the ideas; I pick the one to draw. Please answer in the language we have been speaking.`
		);
</script>

<div class="grid gap-8">
	{#if !draft}
		<Question title="The logo comes once a brand is started" />
	{:else if phase === 'ideas' || more}
		<Question
			eyebrow="Logo"
			title={phase === 'ideas' ? 'What should the logo show?' : 'What should the next drawing show?'}
			why="One real thing, drawn simply. Pick an idea and it is drawn; the name is set beside it."
		/>
		{#if failed}
			<p class="rounded-md bg-muted px-3 py-2 text-sm" role="status">The last drawing did not come out. Try it again, or as a stylised mark.</p>
		{/if}
		{#if studio.state.agent}
			<div>
				<Button variant={ideas ? 'outline' : 'default'} size={ideas ? 'default' : 'lg'} disabled={busy} onclick={askIdeas}>
					{#if studio.isBusy('chat')}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />{:else}<Lightbulb aria-hidden="true" />{/if}
					{ideas ? 'Three other ideas' : 'Suggest three ideas'}
				</Button>
			</div>
		{/if}
		<!-- The ideas are this screen's options, each with its own button. -->
		<div data-guide-stage class="min-w-0"><Ideas {studio} name={draft.name} /></div>
		{#if more}<div><Button variant="ghost" onclick={() => (more = false)}>Back to the drawings</Button></div>{/if}
	{:else}
		<Question
			eyebrow="Logo"
			title={logos.length > 1 ? 'Which one is the logo?' : 'Is this the logo?'}
			why="Each drawing is shown on light, on dark and on the brand colour."
		/>
		<div class="grid gap-5">
			{#each logos as logo (logo.n)}
				<article
					data-guide-stage
					class={['grid min-w-0 gap-4 rounded-xl border-(length:--border-width) bg-card p-4 text-card-foreground shadow-sm sm:p-6', logo.n === chosen ? 'border-primary' : 'border-border']}
					aria-labelledby="guide-logo-{logo.n}"
				>
					<div class="flex flex-wrap items-center gap-3">
						<h2 id="guide-logo-{logo.n}" class="heading min-w-0 flex-1 text-lg break-words">{logo.subject}</h2>
						{#if logo.n === chosen}
							<span class="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground">
								<BadgeCheck class="size-3.5" aria-hidden="true" />The brand’s logo
							</span>
						{:else}
							<Button disabled={busy} onclick={() => choose(logo.n)}>
								{#if choosing === logo.n}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />{:else}<BadgeCheck aria-hidden="true" />{/if}
								This is the one
							</Button>
						{/if}
					</div>
					<Backdrops src={at(logo.url!)} alt="Logo {logo.n}: {logo.subject}" {look} name={imported(logo) ? undefined : logo.name} grounds={logo} />
				</article>
			{/each}
		</div>
		<div class="flex flex-wrap items-center gap-3">
			<Button variant="outline" onclick={() => (more = true)}><Pencil aria-hidden="true" />Draw another</Button>
		</div>
	{/if}
</div>
