<script lang="ts">
	/**
	 * A text of the page as a file to keep (a Markdown brief, the story), made in the page itself,
	 * so it needs no export on the server. Looks like the kit's copy button beside it.
	 */
	let { text, name, label = 'Download' }: { text: string; name: string; label?: string } = $props();

	const href = $derived(`data:text/markdown;charset=utf-8,${encodeURIComponent(text)}`);
</script>

<a
	class="no-print inline-flex h-7 items-center rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
	{href}
	download={name}>{label}</a
>
