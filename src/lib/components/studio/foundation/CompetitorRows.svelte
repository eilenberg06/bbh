<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import Trash from '@lucide/svelte/icons/trash';
	import type { Competitor } from '#lib/brand.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { hexesIn } from './foundation.ts';

	/**
	 * The competitors as rows: name, colours (in words, with hex values where known; the hex values
	 * are shown as swatches), and a note on how they come across. Rows are added and removed here;
	 * the section saves the whole list.
	 */
	let {
		rows,
		set,
		save,
		id,
		describedby
	}: { rows: Competitor[]; set: (rows: Competitor[]) => void; save: () => void; id: string; describedby: string } = $props();

	const blank = (): Competitor => ({ name: '', colors: '', note: '' });
	// An empty list still shows one row to type into.
	const shown = $derived(rows.length ? rows : [blank()]);
	const change = (i: number, patch: Partial<Competitor>) => set(shown.map((row, at) => (at === i ? { ...row, ...patch } : row)));
	const add = () => set([...shown, blank()]);
	const remove = (i: number) => set(rows.filter((_, at) => at !== i));

	function keys(event: KeyboardEvent) {
		if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
			event.preventDefault();
			save();
		}
	}
</script>

<div class="grid gap-3" role="group" aria-describedby={describedby}>
	<div class="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.6fr)_2rem] gap-2 text-xs text-muted-foreground md:grid" aria-hidden="true">
		<span>Name</span><span>Colours</span><span>How they come across</span><span></span>
	</div>
	<ul class="grid gap-3 md:gap-2">
		{#each shown as row, i (i)}
			{@const swatches = hexesIn(row.colors)}
			<li class="grid grid-cols-1 gap-2 rounded-lg border-(length:--border-width) border-border p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.6fr)_2rem] md:items-center md:rounded-none md:border-0 md:p-0">
				<label class="grid gap-1 text-xs text-muted-foreground md:contents">
					<span class="md:sr-only">Name</span>
					<Input
						class="text-foreground"
						id={i === 0 ? id : undefined}
						value={row.name}
						oninput={(event) => change(i, { name: event.currentTarget.value })}
						onkeydown={keys}
						aria-invalid={!row.name.trim() && !!(row.colors.trim() || row.note.trim())}
						aria-label={`Competitor ${i + 1}, name`}
						autocomplete="off"
					/>
				</label>
				<label class="grid gap-1 text-xs text-muted-foreground md:contents">
					<span class="md:sr-only">Colours</span>
					<span class="relative block">
						<Input
							value={row.colors}
							oninput={(event) => change(i, { colors: event.currentTarget.value })}
							onkeydown={keys}
							aria-label={`Competitor ${i + 1}, colours`}
							class={['text-foreground', swatches.length && 'pe-14']}
							autocomplete="off"
						/>
						{#if swatches.length}
							<span class="pointer-events-none absolute inset-y-0 end-2 flex items-center gap-0.5" aria-hidden="true">
								{#each swatches.slice(0, 3) as hex (hex)}
									<span class="size-4 rounded-sm border-(length:--border-width) border-border" style:background-color={hex}></span>
								{/each}
							</span>
						{/if}
					</span>
				</label>
				<label class="grid gap-1 text-xs text-muted-foreground md:contents">
					<span class="md:sr-only">How they come across</span>
					<Input
						class="text-foreground"
						value={row.note}
						oninput={(event) => change(i, { note: event.currentTarget.value })}
						onkeydown={keys}
						aria-label={`Competitor ${i + 1}, how they come across`}
						autocomplete="off"
					/>
				</label>
				<Button
					variant="ghost"
					size="icon-sm"
					class="justify-self-end"
					title="Remove"
					aria-label={`Remove ${row.name.trim() || `competitor ${i + 1}`}`}
					disabled={!rows.length}
					onclick={() => remove(i)}
				>
					<Trash />
				</Button>
			</li>
		{/each}
	</ul>
	<div class="flex flex-wrap items-center gap-3">
		<Button variant="outline" size="sm" onclick={add} disabled={rows.length >= 8}>
			<Plus />Add a competitor
		</Button>
		<span class="text-xs text-muted-foreground">Colours in words with hex values if you know them; write "unknown" rather than a guess.</span>
	</div>
</div>
