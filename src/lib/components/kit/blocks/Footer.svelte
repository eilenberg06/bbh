<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { Separator } from '#lib/components/ui/separator/index.ts';
	import { cn } from '#lib/utils.ts';
	import BrandSign from './BrandSign.svelte';
	import { NOWHERE, nowhere, tag, type BlockContent, type Level } from './content.ts';

	/**
	 * The foot of a page: the logo with the name, the purpose in a sentence, the links in groups,
	 * a form to stay in touch, and the copyright line. The same block as `brand-footer` in the
	 * React export, with the form added. On the kit the links lead nowhere and the form sends
	 * nothing; a valid address says so.
	 */
	let { content, level = 2, class: className }: { content: BlockContent; level?: Level; class?: string } = $props();
	const uid = $props.id();

	const GROUPS = $derived([
		{ title: content.name, links: ['Story', 'How it works', 'Contact'] },
		{ title: 'Help', links: ['Questions', 'Get in touch'] },
		{ title: 'Legal', links: ['Imprint', 'Privacy', 'Terms'] }
	]);

	const year = new Date().getFullYear();
	const tagline = $derived(content.purpose || content.headline);

	let email = $state('');
	let status = $state<'idle' | 'invalid' | 'done'>('idle');

	function submit(event: SubmitEvent) {
		event.preventDefault();
		status = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'done' : 'invalid';
	}
</script>

<footer class={cn('@container border-t-(length:--border-width) border-border bg-muted/40 text-foreground', className)}>
	<div class="grid grid-cols-1 gap-10 px-5 py-12 @2xl:px-10">
		<div class="grid grid-cols-1 gap-10 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
			<div class="grid content-start gap-4">
				<BrandSign name={content.name} logo={content.logo} />
				{#if tagline}<p class="max-w-sm text-sm text-pretty text-muted-foreground">{tagline}</p>{/if}

				<form class="mt-2 grid max-w-sm gap-2" novalidate onsubmit={submit}>
					<Label for="{uid}-email">Stay in touch</Label>
					<div class="flex gap-2">
						<Input
							id="{uid}-email"
							type="email"
							autocomplete="email"
							bind:value={email}
							oninput={() => (status = 'idle')}
							aria-invalid={status === 'invalid' || undefined}
							aria-describedby="{uid}-email-note"
							class="min-w-0 bg-background"
						/>
						<Button type="submit" class="shrink-0">Subscribe</Button>
					</div>
					<p id="{uid}-email-note" aria-live="polite" class={['text-xs', status === 'invalid' ? 'text-destructive' : 'text-muted-foreground']}>
						{status === 'invalid' ? 'An address needs a name, an @ and a domain.' : status === 'done' ? 'Thanks. Nothing was sent: this is the kit.' : `News from ${content.name}, now and then.`}
					</p>
				</form>
			</div>

			<nav aria-label="{content.name}, footer" class="grid grid-cols-2 gap-8 @xl:grid-cols-3">
				{#each GROUPS as group (group.title)}
					<div class="grid content-start gap-3">
						<svelte:element this={tag(level)} class="text-sm font-medium">{group.title}</svelte:element>
						<ul class="grid gap-2 text-sm">
							{#each group.links as link (link)}
								<li>
									<a href={NOWHERE} onclick={nowhere} class="rounded-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">{link}</a>
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			</nav>
		</div>

		<Separator />

		<div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-muted-foreground">
			<p>© {year} {content.name}</p>
			{#if content.eyebrow}<p>{content.eyebrow}</p>{/if}
		</div>
	</div>
</footer>
