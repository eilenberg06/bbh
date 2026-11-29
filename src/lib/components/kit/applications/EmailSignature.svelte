<script lang="ts">
	import Lockup from './Lockup.svelte';
	import { contrastOf } from '#lib/components/kit/colors/sheet.ts';
	import { typeAt, type Brand } from './applications.ts';

	/**
	 * The signature under an email, 600 by 200, as it sits below the last line of a message: the
	 * sign, a rule in the brand colour, the brand's line and its website. The same as the HTML the
	 * page offers to paste (`signatureHtml`), set here in the brand's own faces.
	 */
	let { brand }: { brand: Brand } = $props();

	const t = (id: string) => typeAt(brand.scale, id, 14);
	const words = $derived(brand.words);
	const line = $derived(words.tagline ?? words.headline);
	const named = $derived(Boolean(brand.logos?.named));
	// The website is text: the brand colour only where it reads on the piece's ground, as in the pasted HTML.
	const linkReads = $derived(contrastOf(brand.look.colors[brand.mode].primary, brand.look.colors[brand.mode].background) >= 4.5);
</script>

<div class="flex h-full w-full items-center overflow-hidden bg-background px-10 text-foreground">
	<div class="flex min-w-0 items-center gap-5">
		{#if brand.logos}
			<Lockup {brand} height={named ? 40 : 56} nameStyle="" maxWidth={220} withName={false} />
		{/if}
		<div class="min-w-0 border-l-[3px] border-primary py-1 pl-5">
			{#if !named || !brand.logos}<p class="truncate" style={t('h4')}>{brand.name}</p>{/if}
			{#if line}<p class="line-clamp-2 text-muted-foreground" style={t('small')}>{line}</p>{/if}
			{#if words.domain}<p class="mt-1.5 {linkReads ? 'text-primary' : 'text-foreground'}" style="{t('small')};font-weight:600">{words.domain}</p>{/if}
		</div>
	</div>
</div>
