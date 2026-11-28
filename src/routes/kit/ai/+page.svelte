<script lang="ts">
	import { onMount } from 'svelte';
	import { at } from '#lib/at.ts';
	import PageHeader from '#lib/components/kit/PageHeader.svelte';
	import Section from '#lib/components/kit/Section.svelte';
	import CommandBox from '#lib/components/kit/build/CommandBox.svelte';
	import ConnectTabs from '#lib/components/kit/build/ConnectTabs.svelte';
	import ExportRow from '#lib/components/kit/build/ExportRow.svelte';
	import StarterPrompts from '#lib/components/kit/build/StarterPrompts.svelte';
	import ToolList from '#lib/components/kit/build/ToolList.svelte';
	import { AGENT_FILE_USE, KEY_PLACEHOLDER, isLocal, ordered, serverName, starters, summarise } from '#lib/components/kit/build/connect.ts';
	import { absolute, savedName } from '#lib/components/kit/build/downloads.ts';
	import { pageHref } from '#lib/components/kit/shell/nav.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { PageProps } from './$types';

	/**
	 * The kit's Build with AI page: for someone who wants Claude to build on brand in five minutes.
	 * How to connect Claude Code, claude.ai and other MCP clients to the build server, with this
	 * server's real address; which address needs the server's key, and where to get it (the page is
	 * public, so it never shows the key); what the tools do, from their own descriptions; three
	 * prompts in the brand's own terms; and the files for agents that cannot connect.
	 */
	let { data }: PageProps = $props();

	// The address bar is the better source of the origin once the page runs (see Downloads).
	let seen = $state<string>();
	onMount(() => {
		seen = location.origin;
	});
	const origin = $derived(seen ?? data.origin);

	const draft = $derived(data.draft);
	const name = $derived(draft?.name ?? '');
	const server = $derived(serverName(draft));
	const local = $derived(isLocal(origin));
	const localUrl = $derived(absolute(origin, at('/mcp/build')));
	const keyedUrl = $derived(absolute(origin, at(`/mcp/${KEY_PLACEHOLDER}/build`)));

	const tools = $derived(ordered(data.tools).map(summarise));
	const has = (tool: string) => data.tools.some((entry) => entry.name === tool);
	const components = $derived(data.exports.some((entry) => entry.group === 'components' && entry.file.endsWith('brand-sign-in.json') && !entry.unavailable));
	const prompts = $derived(draft ? starters(draft, { checkCode: has('check_on_brand'), checkCopy: has('check_copy'), components }) : []);
	const agentFiles = $derived(data.exports.filter((entry) => entry.group === 'ai'));
</script>

<svelte:head>
	<title>Build with AI · {name ? `${name} brand` : 'Brand guidelines'}</title>
</svelte:head>

{#if !draft}
	<PageHeader eyebrow="Build" title="Build with AI" lead="Connect Claude to the brand, so what it builds is on brand." />
	<div class="max-w-xl rounded-lg border border-dashed border-border bg-card p-6 text-card-foreground">
		<p class="heading text-xl">No brand has been started yet</p>
		<p class="mt-2 text-muted-foreground">Claude builds with the brand’s decisions: its colours, type, logo and voice. Start a brand, and this page says how to connect.</p>
		<div class="mt-4"><Button href="/start">Start a brand</Button></div>
	</div>
{:else}
	<PageHeader
		eyebrow="Build"
		title="Build with AI"
		lead="Connect Claude to {name} in a few minutes. It then builds with {name}’s own theme, components, logo and voice, instead of guessing."
	>
		{#snippet actions()}
			<Button href={pageHref(at('/kit/downloads'), data.mode)} variant="outline">Just the files</Button>
		{/snippet}
	</PageHeader>

	{#if !data.published}
		<p class="-mt-4 mb-10 max-w-2xl rounded-md border border-dashed border-border px-4 py-3 text-sm">
			<span class="font-medium">{name} is still a draft.</span>
			<span class="text-muted-foreground">Claude can build with it now and will say so; what it builds may need to follow later changes.</span>
		</p>
	{/if}

	<Section id="connect" title="1. Connect" note="Pick your client. Every address below is this server’s own.">
		<ConnectTabs brand={name} {server} {local} {localUrl} {keyedUrl} prompt={data.prompt} />
	</Section>

	<Section id="key" title="The key" note="Which address needs it, and where to get it.">
		<div class="grid gap-4 lg:grid-cols-2">
			<div class="grid content-start gap-3 rounded-lg border border-border p-4">
				<div class="grid gap-1.5">
					<p class="text-sm"><span class="font-medium">On the machine the server runs on:</span> <span class="text-muted-foreground">no key.</span></p>
					<CommandBox text={localUrl} label="the address on the server's own machine" />
				</div>
				<div class="grid gap-1.5">
					<p class="text-sm"><span class="font-medium">From anywhere else:</span> <span class="text-muted-foreground">the key goes into the address.</span></p>
					<CommandBox text={keyedUrl} label="the address with the key" placeholder={KEY_PLACEHOLDER} />
				</div>
			</div>
			<div class="grid content-start gap-3 text-sm/relaxed">
				<p>
					This page is part of the brand kit, which anyone with its link can read, so it never shows the key. The key is the server’s
					<span class="font-mono">MCP_KEY</span> setting, chosen by whoever runs the server and kept where it is hosted (for a server on Railway, in the
					service’s variables). Ask them for the full address.
				</p>
				<p class="text-muted-foreground">
					Keep it like a password: the same key also opens the server’s main MCP endpoint, where the brand can be changed. The build address
					only reads. A server without a key answers on its own machine only.
				</p>
			</div>
		</div>
	</Section>

	<Section id="tools" title="2. What Claude can do" note="The build server’s tools, as they describe themselves. They only read: nothing Claude does through them changes {name}.">
		<ToolList {tools} />
		<div class="mt-6 grid max-w-3xl gap-2 text-sm">
			<p>
				<span class="font-medium">The prompt “{data.prompt}”</span>
				<span class="text-muted-foreground">tells Claude how to use all of this in order: read the design system, install the theme, use ready-made components, the real logo and the voice, then check.</span>
			</p>
			{#if data.skill}
				<p>
					<span class="font-medium">The skill “{data.skill.name}”</span>
					<span class="text-muted-foreground">says the same at more length, for clients that load skills from a server: {data.skill.description}</span>
				</p>
			{/if}
		</div>
	</Section>

	<Section id="prompts" title="3. Start with a prompt" note="Written from {name}’s own strategy, voice and values. Copy one, add what your project is, and send it.">
		<StarterPrompts starters={prompts} />
	</Section>

	<Section
		id="agent-files"
		title="Files for agents"
		note="For an agent that cannot connect to the server: the brand as text it reads, rules to put in a project, a skill to install."
	>
		{#if agentFiles.length}
			<ul class="max-w-4xl divide-y divide-border border-y border-border">
				{#each agentFiles as entry (entry.file)}
					<ExportRow {entry} {origin} note={AGENT_FILE_USE[savedName(entry.file)]} />
				{/each}
			</ul>
		{:else}
			<div class="max-w-2xl rounded-lg border border-dashed border-border px-5 py-5 text-sm">
				<p>This server does not make files for agents yet.</p>
				<p class="mt-1 text-muted-foreground">
					Connect over MCP above, or take <a class="underline underline-offset-4" href={pageHref(at('/kit/downloads'), data.mode)}>brand.json and the theme</a> from Downloads and give them to the agent.
				</p>
			</div>
		{/if}
	</Section>
{/if}
