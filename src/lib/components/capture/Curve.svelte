<script lang="ts">
	let { p, big = false }: { p: [number, number, number, number]; big?: boolean } = $props();
	const s = $derived(big ? 140 : 46);
	const pad = $derived(big ? 10 : 4);
	const X = (x: number) => pad + x * (s - pad * 2);
	const Y = (y: number) => s - pad - y * (s - pad * 2);
</script>

<svg width={s} height={s} viewBox="0 0 {s} {s}" class="block">
	<rect x={0.5} y={0.5} width={s - 1} height={s - 1} rx={big ? 10 : 6} fill="#fafafa" stroke="#ececec" />
	<path d="M{X(0)} {Y(0)} C{X(p[0])} {Y(p[1])} {X(p[2])} {Y(p[3])} {X(1)} {Y(1)}" fill="none" stroke="#161616" stroke-width={big ? 2 : 1.5} stroke-linecap="round" />
	{#if big}
		<line x1={X(0)} y1={Y(0)} x2={X(p[0])} y2={Y(p[1])} stroke="#bbb" />
		<line x1={X(1)} y1={Y(1)} x2={X(p[2])} y2={Y(p[3])} stroke="#bbb" />
		<circle cx={X(p[0])} cy={Y(p[1])} r={3} fill="#fff" stroke="#161616" />
		<circle cx={X(p[2])} cy={Y(p[3])} r={3} fill="#fff" stroke="#161616" />
	{/if}
</svg>
