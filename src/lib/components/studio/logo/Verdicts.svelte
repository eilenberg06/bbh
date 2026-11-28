<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import CircleDashed from '@lucide/svelte/icons/circle-dashed';
	import TriangleAlert from '@lucide/svelte/icons/triangle-exclamation-point';
	import X from '@lucide/svelte/icons/x';
	import type { BoardLogo } from '#lib/studio.ts';
	import { shownAttempt, verdictOf, type Tone } from './describe.ts';

	/**
	 * What the reviewer said about each drawing of a logo, in order: the request it was drawn from
	 * and the verdict. A drawing without a verdict says so as it is ("not reviewed", with why),
	 * never as a pass.
	 */
	let { attempts }: { attempts: BoardLogo['attempts'] } = $props();

	const shown = $derived(shownAttempt(attempts));
	const ICONS: Record<Tone, typeof Check> = { clean: Check, problems: TriangleAlert, unreviewed: CircleDashed, failed: X };
</script>

<ol class="grid gap-2">
	{#each attempts as attempt, i (i)}
		{@const verdict = verdictOf(attempt)}
		{@const Icon = ICONS[verdict.tone]}
		<li class="flex gap-2 text-sm">
			<Icon
				class={['mt-0.5 size-4 shrink-0', verdict.tone === 'failed' ? 'text-destructive' : 'text-muted-foreground']}
				aria-hidden="true"
			/>
			<div class="min-w-0">
				<p>
					<span class="font-medium">Drawing {i + 1}{i === shown && attempts.length > 1 ? ' (shown)' : ''}:</span>
					{verdict.title}{verdict.detail ? `: ${verdict.detail}` : ''}
				</p>
				<p class="text-xs break-words text-muted-foreground">Drawn from “{attempt.subject}”</p>
			</div>
		</li>
	{/each}
</ol>
