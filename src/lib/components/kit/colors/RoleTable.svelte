<script lang="ts">
	import Theme from '#lib/components/brand/Theme.svelte';
	import type { Look } from '#lib/theme.ts';
	import type { Mode, RoleGroup } from './sheet.ts';
	import Values from './Values.svelte';

	/**
	 * Every role of the theme, in light and in dark. Each value sits in a cell of its own mode (a
	 * `Theme` scoped to light or dark), so it is seen on the background it is made for, whatever
	 * the page is set to.
	 */
	let { groups, look }: { groups: RoleGroup[]; look: Look } = $props();
	const MODES: Mode[] = ['light', 'dark'];
</script>

<div class="grid gap-8">
	{#each groups as group (group.title)}
		<div>
			<h3 class="eyebrow mb-2 text-muted-foreground">{group.title}</h3>
			<div class="overflow-hidden rounded-lg border border-border">
				<div class="hidden grid-cols-[minmax(0,1.1fr)_1fr_1fr] border-b border-border bg-muted text-muted-foreground md:grid">
					<span class="eyebrow px-3 py-2">Role</span>
					{#each MODES as mode (mode)}<span class="eyebrow px-3 py-2">{mode}</span>{/each}
				</div>
				{#each group.roles as role (role.token)}
					<div class="grid grid-cols-2 border-b border-border last:border-b-0 md:grid-cols-[minmax(0,1.1fr)_1fr_1fr]">
						<div class="col-span-2 min-w-0 bg-card px-3 py-2.5 text-card-foreground md:col-span-1">
							<p class="font-mono text-sm">--{role.token}</p>
							<p class="mt-0.5 text-sm text-muted-foreground">{role.what}</p>
						</div>
						{#each MODES as mode, i (mode)}
							<Theme {look} {mode} class={['flex min-w-0 flex-col gap-2 border-border px-2 py-2.5 sm:flex-row sm:items-start sm:gap-2.5', i === 0 ? 'md:border-s' : 'border-s']}>
								<span
									class="h-6 w-full shrink-0 rounded-md border border-border [print-color-adjust:exact] sm:mt-1 sm:size-9"
									style:background-color={role[mode].css}
									title="{role.token} in {mode}"
								></span>
								<div class="min-w-0 flex-1">
									<p class="eyebrow px-2 text-muted-foreground md:hidden">{mode}</p>
									<Values formats={role[mode]} only={['hex', 'oklch']} />
								</div>
							</Theme>
						{/each}
					</div>
				{/each}
			</div>
		</div>
	{/each}
</div>
