<script lang="ts">
	import KeyRound from '@lucide/svelte/icons/key-round';

	/**
	 * Shown in place of the text box when this server has no model key, so the studio's assistant
	 * cannot answer. It says that nothing is lost (every step works by clicking) and how to switch the
	 * assistant on.
	 */
</script>

<div class="grid gap-2 rounded-lg border-(length:--border-width) border-border bg-muted/50 p-4 text-sm" role="note">
	<p class="flex items-center gap-2 font-medium">
		<KeyRound class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
		The assistant is not switched on
	</p>
	<p class="text-muted-foreground">
		Everything in the studio works by clicking: add sources, pick options, review and sign off in the panels.
	</p>
	<p class="text-muted-foreground">
		To talk it through with the assistant instead, this server needs a model key: set
		<code class="rounded-sm bg-muted px-1 font-mono text-xs text-foreground">GEMINI_API_KEY</code>
		or <code class="rounded-sm bg-muted px-1 font-mono text-xs text-foreground">ANTHROPIC_API_KEY</code>
		in its <code class="rounded-sm bg-muted px-1 font-mono text-xs text-foreground">.env</code> file and start it again.
	</p>
</div>
