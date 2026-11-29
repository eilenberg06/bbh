<script lang="ts">
	/** The few line icons the pieces use, drawn here in the text colour around them. */
	let { name, size, class: className = '' }: { name: 'arrow' | 'check' | 'chevron' | 'home' | 'search' | 'user' | 'grid'; size: number; class?: string } =
		$props();
</script>

<svg
	viewBox="0 0 24 24"
	width={size}
	height={size}
	fill="none"
	stroke="currentColor"
	stroke-width="2"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	class="shrink-0 {className}"
>
	{#if name === 'arrow'}
		<path d="M5 12h14M13 6l6 6-6 6" />
	{:else if name === 'check'}
		<path d="M5 12.5l4.5 4.5L19 7.5" />
	{:else if name === 'chevron'}
		<path d="M9 6l6 6-6 6" />
	{:else if name === 'home'}
		<path d="M4 10.5L12 4l8 6.5V20h-5.5v-6h-5v6H4z" />
	{:else if name === 'search'}
		<circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" />
	{:else if name === 'user'}
		<circle cx="12" cy="8.5" r="4" /><path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
	{:else}
		<rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect
			x="4"
			y="13.5"
			width="6.5"
			height="6.5"
			rx="1.5"
		/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
	{/if}
</svg>
