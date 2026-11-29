<script lang="ts">
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import { at } from '#lib/at.ts';
	import { byFamily, fontStatus, standInOf, standingWords, type FaceStatus } from '#lib/fonts-status.ts';
	import { lookSoFar } from '#lib/look-so-far.ts';
	import type { StudioState } from '#lib/studio.ts';

	/**
	 * Where the brand's typefaces stand, as a quiet list: each face the look uses with whether it is
	 * loaded from the brand's own file, from Google Fonts, a system face, or missing, and for a
	 * missing one why, what is shown instead and the way to bring its file. Without this a face that
	 * cannot load shows in its fallback and nobody is told. The standing comes from `fontStatus`;
	 * on top of it the browser is asked whether each face that should load really did, because a
	 * file can be listed and still fail (gone, blocked, or refused by the browser).
	 *
	 * `state` is the studio's state (the guide has the same). `upload` is where a missing face's file
	 * can be brought: a function (the studio opens its Collect view), or an address or anchor;
	 * left out, it is the studio's Collect view. Shows nothing while no typeface is known.
	 */
	let {
		state: studioState,
		upload,
		class: className = ''
	}: {
		state: Pick<StudioState, 'draft' | 'preview' | 'fonts'>;
		upload?: (() => void) | string;
		class?: string;
	} = $props();

	const known = $derived(Boolean(studioState.draft?.chosen.fonts ?? studioState.preview?.look.fonts));
	const look = $derived(lookSoFar(studioState.draft, studioState.preview?.look));
	const entries = $derived(known ? byFamily(fontStatus(look, { fonts: studioState.fonts })) : []);

	/** Families that should have loaded and did not, as the browser says. */
	let failed = $state<string[]>([]);

	/** How long after the page's styles arrive a face is asked for again before it counts as not loaded. */
	const WAITS = [0, 600, 1800, 4000];

	async function loads(entry: FaceStatus, weight: number): Promise<boolean> {
		for (const wait of WAITS) {
			if (wait) await new Promise((done) => setTimeout(done, wait));
			try {
				// The family is passed to the browser's own font parser, in quotes; a name with a quote in it is not asked for.
				if (/["\\]/.test(entry.family)) return true;
				const faces = await document.fonts.load(`${weight} 16px "${entry.family}"`);
				if (faces.length) return faces.some((face) => face.status === 'loaded');
			} catch {
				return false;
			}
		}
		return false;
	}

	$effect(() => {
		const asked = entries.filter((entry) => entry.state === 'file' || entry.state === 'google');
		const weights = new Map(asked.map((entry) => [entry.family, look.fonts[entry.role].weights[0] ?? 400]));
		let current = true;
		void Promise.all(asked.map(async (entry) => ((await loads(entry, weights.get(entry.family)!)) ? null : entry.family))).then((names) => {
			if (current) failed = names.filter((name): name is string => name !== null);
		});
		return () => {
			current = false;
		};
	});

	const standIn = (entry: FaceStatus) => entry.standIn ?? standInOf(look.fonts[entry.role].fallback);
	const linkClass =
		'rounded-sm font-medium text-foreground underline underline-offset-4 outline-none transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring';
</script>

{#if entries.length}
	<section class={['grid min-w-0 gap-2 text-sm', className]} aria-label="Typefaces" data-font-status>
		<h3 class="eyebrow text-muted-foreground">Typefaces</h3>
		<ul class="grid min-w-0 gap-1.5">
			{#each entries as entry (entry.family)}
				{@const unloaded = failed.includes(entry.family)}
				{@const missing = entry.state === 'missing' || unloaded}
				<li class="min-w-0 text-pretty break-words" data-font-family={entry.family} data-font-state={unloaded ? 'unloaded' : entry.state}>
					<span class="font-medium">{entry.family}</span>
					<span class="text-muted-foreground">for {entry.roles}:</span>
					{#if missing}
						<span class="inline-flex items-baseline gap-1 font-medium">
							<CircleAlert class="size-3.5 shrink-0 translate-y-0.5 text-destructive" aria-hidden="true" />{entry.state === 'missing' ? 'missing' : 'not loaded'}.
						</span>
						<span class="text-muted-foreground">
							{#if entry.state === 'missing'}
								{entry.reason}
							{:else if entry.state === 'file'}
								Its file is kept, but this browser could not load it.
							{:else}
								Google Fonts could not be reached from this browser.
							{/if}
							Shown in {standIn(entry)} for now.
						</span>
						{#if entry.state !== 'google'}
							{#if typeof upload === 'function'}
								<button type="button" class={linkClass} onclick={upload}>Upload the font file</button>
							{:else}
								<a class={linkClass} href={upload ?? at('/studio?view=collect')}>Upload the font file</a>
							{/if}
						{/if}
					{:else}
						<span class="text-muted-foreground">{standingWords(entry)}.</span>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}
