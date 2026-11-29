<script lang="ts">
	import AppScreen from './AppScreen.svelte';
	import BusinessCard from './BusinessCard.svelte';
	import EmailSignature from './EmailSignature.svelte';
	import Landing from './Landing.svelte';
	import Post from './Post.svelte';
	import ProductCard from './ProductCard.svelte';
	import Slide from './Slide.svelte';
	import Story from './Story.svelte';
	import type { Brand } from './applications.ts';

	/** One piece by its name, drawn at its real size. The page scales it to fit; the PNG is taken of it as it is. */
	let { name, brand }: { name: string; brand: Brand } = $props();
</script>

{#if name === 'landing'}
	<Landing {brand} />
{:else if name === 'product'}
	<ProductCard {brand} />
{:else if name === 'app-screen'}
	<AppScreen {brand} />
{:else if name === 'post'}
	<Post {brand} />
{:else if name === 'story'}
	<Story {brand} />
{:else if name === 'slide'}
	<Slide {brand} />
{:else if name === 'business-card'}
	<BusinessCard {brand} side="front" />
{:else if name === 'business-card-back'}
	<BusinessCard {brand} side="back" />
{:else if name === 'email-signature'}
	<EmailSignature {brand} />
{/if}
