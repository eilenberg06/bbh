<script lang="ts">
	/**
	 * The head of every guide screen: the one question as a large heading in plain words, and at
	 * most one short line on why it matters. The heading takes the focus when the screen changes
	 * (the page moves it there), so it can be focused but is no stop on the way through with Tab.
	 */
	let { eyebrow, title, why, lang }: { eyebrow?: string; title: string; why?: string; lang?: string } = $props();
</script>

<header class="grid max-w-3xl gap-3">
	{#if eyebrow}<p class="eyebrow text-muted-foreground">{eyebrow}</p>{/if}
	<h1 id="guide-title" tabindex="-1" class="heading text-3xl leading-[1.1] text-balance break-words outline-none sm:text-5xl" {lang}>{title}</h1>
	{#if why}<p class="max-w-2xl text-base text-pretty text-muted-foreground sm:text-lg">{why}</p>{/if}
</header>
