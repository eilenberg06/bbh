<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { cn } from '#lib/utils.ts';
	import { tag, type BlockContent, type Level } from './content.ts';

	/**
	 * What the brand stands for as a grid: its values, each with what it means and its keywords,
	 * under the purpose and the mission. The same block as `brand-feature-grid` in the React export.
	 * Without values it renders nothing; the section says what to decide first.
	 */
	let { content, level = 2, class: className }: { content: BlockContent; level?: Level; class?: string } = $props();

	const title = $derived(content.purpose || content.headline);
	const intro = $derived(content.purpose ? content.mission : content.body);
</script>

{#if content.values.length}
	<section class={cn('@container bg-background text-foreground', className)}>
		<div class="grid grid-cols-1 gap-10 px-5 py-14 @2xl:px-10 @2xl:py-20">
			<div class="grid max-w-3xl gap-4">
				<p class="text-sm font-medium text-primary">Why {content.name}</p>
				<svelte:element this={tag(level)} class="heading text-3xl/[1.1] tracking-tight text-balance @2xl:text-4xl/[1.08]">{title}</svelte:element>
				{#if intro}<p class="text-lg text-pretty text-muted-foreground">{intro}</p>{/if}
			</div>

			<ul class="grid grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
				{#each content.values as value, i (value.value)}
					<li class="min-w-0">
						<Card.Root class="h-full">
							<Card.Header class="gap-2">
								<span class="font-mono text-sm text-primary" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
								<svelte:element this={tag(level, 1)} class="heading text-xl/tight">{value.value}</svelte:element>
								<Card.Description class="text-pretty">{value.meaning}</Card.Description>
							</Card.Header>
							{#if value.keywords.length}
								<Card.Content class="mt-auto flex flex-wrap gap-1.5">
									{#each value.keywords as word (word)}
										<Badge variant="outline">{word}</Badge>
									{/each}
								</Card.Content>
							{/if}
						</Card.Root>
					</li>
				{/each}
			</ul>
		</div>
	</section>
{/if}
