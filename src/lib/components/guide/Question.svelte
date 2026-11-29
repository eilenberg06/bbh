<script lang="ts">
	/**
	 * The head of every guide screen: the one question as a modest heading in plain words, and at
	 * most one short line on why it is asked. The answers below it are the largest thing on the
	 * screen, not this. The heading takes the focus when the screen changes (the page moves it
	 * there), so it can be focused but is no stop on the way through with Tab.
	 */
	let { eyebrow, title, why, lang }: { eyebrow?: string; title: string; why?: string; lang?: string } = $props();
</script>

<header class="grid max-w-3xl gap-2" data-rise style:--rise="0">
	{#if eyebrow}<p class="eyebrow text-muted-foreground">{eyebrow}</p>{/if}
	<h1 id="guide-title" tabindex="-1" class="heading text-2xl/tight break-words outline-none sm:text-3xl/tight" {lang}>{title}</h1>
	{#if why}<p class="max-w-2xl text-sm text-pretty text-muted-foreground sm:text-base">{why}</p>{/if}
</header>
