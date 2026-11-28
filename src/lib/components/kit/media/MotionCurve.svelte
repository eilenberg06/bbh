<script lang="ts">
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { onMount } from 'svelte';
	import type { Motion } from '#lib/brand.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { pointsOf } from './motion.ts';
	import { Replay } from './replay.svelte.ts';

	/**
	 * The easing drawn as a curve, with its two handles, and played: a dot on the time axis moves
	 * evenly while the dot beside the curve moves the way the brand moves. Below, the same move on a
	 * track, next to an even one, so the difference is easy to see. `replay` going up plays it again.
	 */
	let { motion, replay = 0 }: { motion: Motion; replay?: number } = $props();

	const points = $derived(pointsOf(motion.easing));
	const [x1, y1, x2, y2] = $derived(points ?? [0, 0, 1, 1]);
	// Progress runs bottom to top. Room above and below for handles and an overshoot.
	const top = $derived(Math.max(1, y1, y2));
	const bottom = $derived(Math.min(0, y1, y2));
	const S = 100;
	const Y = (y: number) => (top - y) * S;
	const viewBox = $derived(`-14 -14 ${S + 40} ${(top - bottom) * S + 44}`);
	const curve = $derived(`M0,${Y(0)} C${x1 * S},${Y(y1)} ${x2 * S},${Y(y2)} ${S},${Y(1)}`);

	const run = new Replay();
	onMount(() => {
		run.play();
		return () => run.stop();
	});
	let seen = 0;
	$effect(() => {
		if (replay > seen) {
			seen = replay;
			run.play();
		}
	});

	// While jumping back to the start nothing may animate, so the transition class is left off.
	const moving = (property: string) => (run.moving ? property : '');
</script>

<div class="grid gap-5">
	<div class="relative mx-auto w-full max-w-[22rem]">
		<svg {viewBox} class="block h-auto w-full overflow-visible" role="img" aria-label={`The curve ${motion.easing}`}>
			<!-- the start and the end of the move -->
			<path d={`M0,${Y(0)} H${S} M0,${Y(1)} H${S} M0,${Y(0)} V${Y(1)} M${S},${Y(0)} V${Y(1)}`} fill="none" stroke="var(--border)" stroke-width="1" />
			<path d={curve} fill="none" stroke="var(--primary)" stroke-width="3.5" stroke-linecap="round" />
			{#if points}
				<g stroke="var(--muted-foreground)" stroke-width="1" fill="var(--background)">
					<path d={`M0,${Y(0)} L${x1 * S},${Y(y1)} M${S},${Y(1)} L${x2 * S},${Y(y2)}`} stroke-dasharray="3 3" />
					<circle cx={x1 * S} cy={Y(y1)} r="3.5" />
					<circle cx={x2 * S} cy={Y(y2)} r="3.5" />
				</g>
			{/if}
			<!-- time: moves evenly along the bottom -->
			<circle
				cx="0"
				cy={Y(bottom) + 10}
				r="4"
				fill="var(--muted-foreground)"
				class={moving('transition-transform')}
				style:transform={`translateX(${run.at * S}px)`}
				style:transition-timing-function="linear"
			/>
			<!-- progress: moves the brand's way, beside the curve -->
			<circle
				cx={S + 16}
				cy={Y(0)}
				r="6"
				fill="var(--primary)"
				class={moving('transition-transform')}
				style:transform={`translateY(${-run.at * S}px)`}
			/>
			<text x={S / 2} y={Y(bottom) + 24} text-anchor="middle" font-size="8" fill="var(--muted-foreground)" class="font-mono">time</text>
		</svg>
	</div>

	<div class="grid gap-2.5 rounded-lg bg-muted/60 p-4">
		{#each [{ name: 'Brand', even: false }, { name: 'Even', even: true }] as lane (lane.name)}
			<div class="grid grid-cols-[3.5rem_1fr] items-center gap-3">
				<span class="text-xs text-muted-foreground">{lane.name}</span>
				<div class="relative h-5">
					<div class="absolute inset-x-0 top-1/2 h-px bg-border"></div>
					<div
						class={['absolute top-0 size-5 rounded-full', moving('transition-[left,translate]'), lane.even ? 'bg-muted-foreground/50' : 'bg-primary']}
						style:left={`${run.at * 100}%`}
						style:translate={`${-run.at * 100}% 0`}
						style:transition-timing-function={lane.even ? 'linear' : undefined}
					></div>
				</div>
			</div>
		{/each}
	</div>

	<div class="no-print flex justify-center">
		<Button variant="outline" size="sm" onclick={() => run.play()}><RotateCcw /> Play the curve</Button>
	</div>
</div>
