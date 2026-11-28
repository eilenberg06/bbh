<script lang="ts">
	import CommandBox from './CommandBox.svelte';
	import { KEY_PLACEHOLDER, bridgeJson, claudeCodeCommand, mcpJson, promptCommand } from './connect.ts';

	/**
	 * How to connect a client to the build server, one tab per kind of client: Claude Code, claude.ai,
	 * and every other MCP client. Each shows the address it needs, with this server's origin and,
	 * where the address needs the key, a marked stand-in for it. All tabs are printed.
	 */
	let {
		brand,
		server,
		local,
		localUrl,
		keyedUrl,
		prompt
	}: {
		/** The brand's name, for the connector's name. */
		brand: string;
		/** The name the server is added under (`halde`). */
		server: string;
		/** True when the page is open on this machine, where `localUrl` answers without a key. */
		local: boolean;
		localUrl: string;
		keyedUrl: string;
		/** The server's prompt (`build-on-brand`). */
		prompt: string;
	} = $props();

	const TABS = [
		{ id: 'claude-code', title: 'Claude Code' },
		{ id: 'claude-ai', title: 'claude.ai' },
		{ id: 'other', title: 'Other clients' }
	] as const;
	type Tab = (typeof TABS)[number]['id'];

	let active = $state<Tab>('claude-code');
	const buttons: Record<string, HTMLButtonElement> = {};

	// A tab list is one stop for Tab; the arrow keys move between tabs.
	function onkeydown(event: KeyboardEvent) {
		const i = TABS.findIndex((tab) => tab.id === active);
		const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[event.key];
		if (next === undefined) return;
		event.preventDefault();
		active = TABS[(next + TABS.length) % TABS.length].id;
		buttons[active]?.focus();
	}

	/** The address a client on another machine uses. On this machine Claude Code can use the one without a key. */
	const codeUrl = $derived(local ? localUrl : keyedUrl);
	const keyIn = (url: string) => (url.includes(KEY_PLACEHOLDER) ? KEY_PLACEHOLDER : undefined);
</script>

<div class="rounded-lg border border-border bg-card text-card-foreground shadow-sm">
	<div class="no-print flex gap-1 overflow-x-auto border-b border-border px-2 pt-2" role="tablist" aria-label="Your client" tabindex="-1" {onkeydown}>
		{#each TABS as tab (tab.id)}
			<button
				bind:this={buttons[tab.id]}
				type="button"
				role="tab"
				id="tab-{tab.id}"
				aria-controls="panel-{tab.id}"
				aria-selected={active === tab.id}
				tabindex={active === tab.id ? 0 : -1}
				class={[
					'-mb-px rounded-t-md border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
					active === tab.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
				]}
				onclick={() => (active = tab.id)}>{tab.title}</button
			>
		{/each}
	</div>

	<!-- Claude Code -->
	<div id="panel-claude-code" role="tabpanel" aria-labelledby="tab-claude-code" class={['p-5 sm:p-6', active !== 'claude-code' && 'hidden print:block']}>
		<h3 class="heading hidden text-lg print:block">Claude Code</h3>
		<ol class="grid gap-5">
			<li class="grid gap-2">
				<p><span class="font-medium">1. In your project’s folder, run:</span></p>
				<CommandBox text={claudeCodeCommand(server, codeUrl)} label="the command that adds the server to Claude Code" placeholder={keyIn(codeUrl)} />
				{#if local}
					<p class="text-sm text-muted-foreground">This address answers on this machine only, without a key. From another computer, use the address with the key (see “The key” below).</p>
				{:else}
					<p class="text-sm text-muted-foreground">Replace <span class="font-mono">{KEY_PLACEHOLDER}</span> with the server’s key before you run it.</p>
				{/if}
			</li>
			<li class="grid gap-2">
				<p><span class="font-medium">2. Start a new Claude Code session</span> <span class="text-muted-foreground">(servers are loaded when a session starts), and type <span class="font-mono">/mcp</span> to see it connected.</span></p>
			</li>
			<li class="grid gap-2">
				<p><span class="font-medium">3. Begin with the server’s own prompt,</span> <span class="text-muted-foreground">or with one of the prompts further down:</span></p>
				<CommandBox text={promptCommand(server, prompt)} label="the slash command of the prompt {prompt}" />
			</li>
		</ol>
	</div>

	<!-- claude.ai -->
	<div id="panel-claude-ai" role="tabpanel" aria-labelledby="tab-claude-ai" class={['p-5 sm:p-6', active !== 'claude-ai' && 'hidden print:block']}>
		<h3 class="heading hidden text-lg print:block">claude.ai</h3>
		{#if local}
			<p class="mb-5 rounded-md border border-dashed border-border px-4 py-3 text-sm">
				claude.ai connects from the internet, so it cannot reach a server on this machine. Once this server runs at a public address, the address
				below with that server’s origin works; until then, use Claude Code.
			</p>
		{/if}
		<ol class="grid gap-5">
			<li class="grid gap-1">
				<p class="font-medium">1. Open Settings, then Connectors, and choose “Add custom connector”.</p>
				<p class="text-sm text-muted-foreground">On a Team or Enterprise plan, an owner adds it for the organisation first, under the organisation’s settings.</p>
			</li>
			<li class="grid gap-2">
				<p class="font-medium">2. Name it “{brand} brand” and paste this as the server’s address:</p>
				<CommandBox text={keyedUrl} label="the address of the server for claude.ai" placeholder={keyIn(keyedUrl)} />
				<p class="text-sm text-muted-foreground">Replace <span class="font-mono">{KEY_PLACEHOLDER}</span> with the server’s key. Leave the advanced settings empty: the key in the address is the whole sign-in.</p>
			</li>
			<li class="grid gap-1">
				<p class="font-medium">3. In a chat, turn the connector on in the tools menu, and ask.</p>
				<p class="text-sm text-muted-foreground">The prompt “{prompt}” is offered there too, as a starting point.</p>
			</li>
		</ol>
	</div>

	<!-- Other clients -->
	<div id="panel-other" role="tabpanel" aria-labelledby="tab-other" class={['p-5 sm:p-6', active !== 'other' && 'hidden print:block']}>
		<h3 class="heading hidden text-lg print:block">Other clients</h3>
		<div class="grid gap-5">
			<div class="grid gap-2">
				<p><span class="font-medium">Clients that connect over HTTP</span> <span class="text-muted-foreground">(Cursor, Windsurf, VS Code, and most others) take a block like this in their MCP settings:</span></p>
				<CommandBox block text={mcpJson(server, codeUrl)} label="the MCP configuration" placeholder={keyIn(codeUrl)} />
				<p class="text-sm text-muted-foreground">
					Some call the outer key <span class="font-mono">servers</span> instead of <span class="font-mono">mcpServers</span>. The server speaks Streamable
					HTTP and asks for no sign-in{local ? '' : ' beyond the key in the address'}.
				</p>
			</div>
			<div class="grid gap-2">
				<p><span class="font-medium">Clients that only start programs on your machine</span> <span class="text-muted-foreground">reach it through <span class="font-mono">mcp-remote</span>:</span></p>
				<CommandBox block text={bridgeJson(server, codeUrl)} label="the MCP configuration through mcp-remote" placeholder={keyIn(codeUrl)} />
			</div>
		</div>
	</div>
</div>
