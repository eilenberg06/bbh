<script lang="ts">
	import OptionsPage from '#lib/components/brand/OptionsPage.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<OptionsPage {...data} standalone />
