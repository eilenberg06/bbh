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
	import { cn } from '#lib/utils.ts';
	import ChoiceGroup from './ChoiceGroup.svelte';
	import ChoiceTile from './ChoiceTile.svelte';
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
	/** The drawing marked: the person's tap, else the logo that is chosen. */
	let selected = $state(-1);
	const marked = $derived(selected >= 0 ? selected : logos.findIndex((logo) => logo.n === chosen));
	const pickedLogo = $derived(marked >= 0 ? logos[marked] : undefined);

	async function choose(n: number) {
		choosing = n;
		const result = await guide.answer(() => studio.act('choose_logo', { logo: n }));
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

<div class="grid gap-6">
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
		<ChoiceGroup label="The drawings" count={logos.length} onselect={(i) => (selected = i)} class={cn('grid grid-cols-1 gap-4', logos.length > 1 && 'lg:grid-cols-2')}>
			{#each logos as logo, i (logo.n)}
				<div class="grid min-w-0" data-guide-stage data-rise style:--rise={i + 1}>
					<ChoiceTile
						kind="radio"
						data-index={i}
						tabindex={i === (marked >= 0 ? marked : 0) ? 0 : -1}
						selected={i === marked}
						quiet={marked >= 0 && i !== marked}
						busy={choosing === logo.n}
						title={logo.subject}
						line={logo.n === chosen ? 'The brand’s logo now.' : undefined}
						onclick={() => (selected = i)}
					>
						{#snippet visual()}
							<span class="block p-3 sm:p-4"><Backdrops src={at(logo.url!)} alt="Logo {logo.n}: {logo.subject}" {look} name={imported(logo) ? undefined : logo.name} grounds={logo} /></span>
						{/snippet}
					</ChoiceTile>
				</div>
			{/each}
		</ChoiceGroup>
		<div class="flex flex-wrap items-center gap-3" data-rise style:--rise={logos.length + 1}>
			<Button size="lg" class="max-sm:w-full sm:min-w-56" disabled={!pickedLogo || busy || pickedLogo.n === chosen} onclick={() => pickedLogo && choose(pickedLogo.n)}>
				{#if pickedLogo && choosing === pickedLogo.n}<LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />Recording…
				{:else if pickedLogo && pickedLogo.n === chosen}<BadgeCheck aria-hidden="true" />It is the logo
				{:else if pickedLogo}<BadgeCheck aria-hidden="true" />This is the one
				{:else}Pick a drawing above{/if}
			</Button>
			<Button variant="ghost" onclick={() => (more = true)}><Pencil aria-hidden="true" />Draw another</Button>
		</div>
	{/if}
</div>
