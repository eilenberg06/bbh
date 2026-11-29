<script lang="ts">
	import { onMount } from 'svelte';
	import { at } from '#lib/at.ts';
	import PageHeader from '#lib/components/kit/PageHeader.svelte';
	import Section from '#lib/components/kit/Section.svelte';
	import ConnectTabs from '#lib/components/kit/build/ConnectTabs.svelte';
	import ExportRow from '#lib/components/kit/build/ExportRow.svelte';
	import StarterPrompts from '#lib/components/kit/build/StarterPrompts.svelte';
	import ToolList from '#lib/components/kit/build/ToolList.svelte';
	import { AGENT_FILE_USE, ADDRESS_PLACEHOLDER, ordered, serverName, starters, summarise } from '#lib/components/kit/build/connect.ts';
	import { savedName } from '#lib/components/kit/build/downloads.ts';
	import { pageHref } from '#lib/components/kit/shell/nav.ts';
	import { useTeam } from '#lib/components/kit/shell/viewer.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { PageProps } from './$types';

	/**
	 * The kit's Build with AI page: for someone who wants Claude to build on brand in five minutes.
	 * How to connect Claude Code, claude.ai and other MCP clients to the brand's build server; where
	 * its address is (it holds the brand's secret key and the kit can be public, so the page never
	 * shows it: the public is told the team has it, the team gets a link to the team page, where it
	 * is copied); what the tools do, from their own descriptions; three prompts in the brand's own
	 * terms; and the files for agents that cannot connect.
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
	const team = useTeam();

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
		<div class="mt-4"><Button href={at('/start')}>Start a brand</Button></div>
	</div>
{:else}
	<PageHeader
		eyebrow="Build"
		title="Build with AI"
		lead="Connect Claude to {name} in a few minutes. It then builds with {name}’s own theme, components, logo and voice, instead of guessing."
	>
		{#snippet actions()}
			<Button href={pageHref(at('/kit/downloads'), data.mode, data.home)} variant="outline">Just the files</Button>
		{/snippet}
	</PageHeader>

	{#if !data.published}
		<p class="-mt-4 mb-10 max-w-2xl rounded-md border border-dashed border-border px-4 py-3 text-sm">
			<span class="font-medium">{name} is still a draft.</span>
			<span class="text-muted-foreground">Claude can build with it now and will say so; what it builds may need to follow later changes.</span>
		</p>
	{/if}

	<Section id="connect" title="1. Connect" note="Pick your client. Put {name}’s build address where the commands say {ADDRESS_PLACEHOLDER}.">
		<ConnectTabs brand={name} {server} prompt={data.prompt} />
	</Section>

	<Section id="address" title="The address" note="Where to get it, and how to keep it.">
		<div class="grid max-w-3xl gap-3 rounded-lg border border-border p-4 text-sm/relaxed">
			{#if team()}
				<p>
					{name}’s build address is on the team page, ready to copy, together with the address that can change the brand. Anyone who has
					it can read the brand through it, so share it only with the people and tools that build for {name}; it can be renewed there,
					which stops the old one.
				</p>
				<p><Button href={at('/team')} variant="outline" size="sm">Copy it on the team page</Button></p>
			{:else}
				<p>
					{name}’s team has the address. It holds a key of the brand’s own, so it is not on this page: ask the team for it, and keep it
					like a password.
				</p>
			{/if}
			<p class="text-muted-foreground">The build address only reads: nothing a client does through it changes {name}.</p>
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
					Connect over MCP above, or take <a class="underline underline-offset-4" href={pageHref(at('/kit/downloads'), data.mode, data.home)}>brand.json and the theme</a> from Downloads and give them to the agent.
				</p>
			</div>
		{/if}
	</Section>
{/if}
