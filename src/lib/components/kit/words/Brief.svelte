<script lang="ts">
	import CopyButton from '#lib/components/kit/CopyButton.svelte';
	import Download from './Download.svelte';

	/**
	 * The writing brief as it will be pasted: in the mono face, on the muted surface, with copy and
	 * download. Long briefs scroll inside their box on screen and print whole.
	 */
	let { text, name }: { text: string; name: string } = $props();
</script>

<div class="overflow-hidden rounded-lg border border-border bg-muted break-inside-avoid">
	<div class="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
		<p class="font-mono text-xs text-muted-foreground">{name}</p>
		<div class="flex items-center gap-2">
			<CopyButton {text} label="Copy the brief" />
			<Download {text} {name} />
		</div>
	</div>
	<pre class="max-h-[32rem] overflow-auto px-4 py-4 font-mono text-[0.8125rem]/6 whitespace-pre-wrap text-foreground print:max-h-none"><code>{text}</code></pre>
</div>
