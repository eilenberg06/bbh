<script lang="ts">
	import { at } from '#lib/at.ts';
	import type { Brand } from '#lib/brand-json.ts';
	import type { RunEvent } from '#lib/capture-events.ts';
	import Board from './Board.svelte';
	import Mark from './Mark.svelte';

	type Step = { id: string; label: string; status: 'active' | 'done' | 'skipped'; t: number; findings: Extract<RunEvent, { type: 'finding' }>[] };

	let { id, url, guidelineUrl, initialBrand }: { id: string; url: string; guidelineUrl?: string; initialBrand: Brand | null } = $props();

	// svelte-ignore state_referenced_locally
	let brand: Brand | null = $state(initialBrand);
	let events = $state<RunEvent[]>([]);
	let error = $state<string | null>(null);
	let startedAt = $state(0);
	let now = $state(0);
	let showLog = $state(false);
	let bottom: HTMLDivElement | undefined = $state();

	$effect(() => {
		startedAt = Date.now();
		now = Date.now();
	});

	// Progress: replayed and then live from the server; closed once the board is shown.
	$effect(() => {
		if (brand && !showLog) return;
		const es = new EventSource(at(`/capture/api/${id}/events`));
		const seen: RunEvent[] = [];
		es.onmessage = (m) => {
			const ev = JSON.parse(m.data) as RunEvent;
			seen.push(ev);
			events = [...seen];
			if (ev.type === 'done') {
				es.close();
				if (!brand)
					fetch(at(`/capture/api/${id}`))
						.then((r) => r.json())
						.then((b) => setTimeout(() => (brand = b), 900));
			}
			if (ev.type === 'error') {
				es.close();
				error = ev.message;
			}
		};
		// A dropped connection reconnects by itself, and the server replays the run from the start.
		es.onopen = () => (seen.length = 0);
		return () => es.close();
	});

	$effect(() => {
		if (brand) return;
		const t = setInterval(() => (now = Date.now()), 100);
		return () => clearInterval(t);
	});

	const steps = $derived.by(() => {
		const list: Step[] = [];
		for (const e of events) {
			if (e.type === 'step') {
				const s = list.find((x) => x.id === e.id);
				if (s) {
					s.label = e.label;
					s.status = e.status;
				} else list.push({ id: e.id, label: e.label, status: e.status, t: e.t, findings: [] });
			} else if (e.type === 'finding') {
				const s = list.find((x) => x.id === e.step) || list.at(-1);
				s?.findings.push(e);
			}
		}
		return list;
	});
	const pages = $derived(events.filter((e): e is Extract<RunEvent, { type: 'page' }> => e.type === 'page'));
	const done = $derived(events.some((e) => e.type === 'done'));
	const last = $derived(events.at(-1));
	const elapsed = $derived((last?.type === 'done' ? last.durationMs : now - startedAt) / 1000);
	const hostOf = (u: string) => new URL(u).host.replace(/^www\./, '');
	const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
	const pathOf = (u: string) => {
		try {
			const x = new URL(u);
			return x.host.replace(/^www\./, '') + (x.pathname === '/' ? '' : x.pathname);
		} catch {
			return u;
		}
	};

	// Fonts announced by the capture, so their findings show an "Aa" in the real face.
	$effect(() => {
		for (const e of events)
			if (e.type === 'finding' && e.font?.css) {
				const name = `run-${slug(e.font.family)}`;
				if ([...document.fonts].some((f) => f.family === name)) continue;
				try {
					const face = new FontFace(name, `url("${encodeURI(at(e.font.css))}")`, { display: 'swap' });
					document.fonts.add(face);
					face.load().catch(() => {});
				} catch {
					// skipped
				}
			}
	});

	$effect(() => {
		void events.length;
		bottom?.scrollIntoView({ behavior: 'smooth', block: 'end' });
	});
</script>

{#if brand && !showLog}
	<Board {brand} onShowLog={() => (showLog = true)} />
{:else}
	<main class="min-h-screen">
		<header class="sticky top-0 z-10 flex h-12 items-center justify-between bg-chrome/90 px-5 backdrop-blur">
			<div class="flex items-center gap-3">
				<Mark />
				<span class="text-[13px] text-ink">{done ? 'Captured' : error ? 'Stopped' : 'Capturing'} {hostOf(url)}</span>
				{#if guidelineUrl}<span class="text-[13px] text-muted">+ {new URL(guidelineUrl).host}</span>{/if}
			</div>
			<div class="flex items-center gap-4">
				{#if brand}
					<button onclick={() => (showLog = false)} class="text-[12px] text-ink-2 hover:text-ink">Back to board</button>
				{/if}
				<span class="num text-muted" aria-live="off">{elapsed.toFixed(1)}s</span>
			</div>
		</header>
		<div class="mx-auto grid max-w-[1180px] grid-cols-1 gap-14 px-5 pt-10 pb-24 lg:grid-cols-[minmax(0,1fr)_400px]">
			<section>
				<h1 class="sr-only">{done ? 'Captured' : error ? 'The capture stopped' : 'Capturing'} {hostOf(url)}</h1>
				<p class="sr-only" aria-live="polite">{error ? `The capture stopped: ${error}` : done ? 'Captured. Laying out the board.' : (steps.at(-1)?.label ?? 'Starting a browser')}</p>
				<ol class="relative">
					{#each steps as s, i (s.id)}
						<li class="rise relative pb-6 pl-8">
							{#if i < steps.length - 1}<span class="absolute top-5 bottom-0 left-[7px] w-px bg-line"></span>{/if}
							{@render statusIcon(s.status === 'active' && error ? 'skipped' : s.status)}
							<div class="text-[15px] leading-5 tracking-[-0.005em] {s.status === 'skipped' ? 'text-muted' : 'text-ink'}">{s.label}</div>
							{#if s.findings.length}
								<ul class="mt-2 space-y-1.5">
									{#each s.findings as f, j (j)}
										<li class="rise flex items-center gap-2.5 text-[13px] leading-5 text-ink-2">
											{#if f.swatches?.length}
												<span class="flex shrink-0">
													{#each f.swatches.slice(0, 10) as col, k (k)}
														<span class="-ml-0.5 h-3.5 w-3.5 rounded-[3px] ring-2 ring-chrome first:ml-0" style="background:{col};box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)"></span>
													{/each}
												</span>
											{/if}
											{#if f.font?.css}
												<span class="shrink-0 text-[18px] leading-5 text-ink" style="font-family:'run-{slug(f.font.family)}', system-ui">Aa</span>
											{/if}
											{#if f.image}<img src={at(f.image)} alt="" class="hairline h-8 w-12 shrink-0 rounded-[4px] object-cover" />{/if}
											<span class="min-w-0">{f.text}</span>
										</li>
									{/each}
								</ul>
							{/if}
						</li>
					{/each}
					{#if !events.length && !error}
						<li class="relative pl-8 text-[15px] text-muted">{@render statusIcon('active')} Starting a browser…</li>
					{/if}
				</ol>
				{#if error}
					<div class="hairline mt-4 rounded-[10px] bg-tile p-4 text-[13px] text-ink-2">
						<div class="mb-1 font-medium text-ink">The capture stopped</div>
						{error}
						<div class="mt-3"><a href={at('/capture')} class="underline underline-offset-2">Try again</a></div>
					</div>
				{/if}
				{#if done && !brand}<div class="rise pl-8 text-[13px] text-muted">Laying out the board…</div>{/if}
				<div bind:this={bottom}></div>
			</section>
			<aside class="hidden lg:block">
				<div class="sticky top-20">
					<div class="label mb-3 flex justify-between"><span>Pages read</span><span class="num">{pages.length}</span></div>
					<div class="grid grid-cols-2 gap-3">
						{#each pages as p, i (i)}
							<figure class="rise">
								<div class="hairline aspect-[16/10] overflow-hidden rounded-[8px] bg-tile">
									<img src={at(`/capture/api/${id}/files/${p.thumb}`)} alt="" class="h-full w-full object-cover object-top" />
								</div>
								<figcaption class="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted">
									<span class="truncate">{pathOf(p.url)}</span>
									{#if p.kind === 'guideline'}<span class="shrink-0 text-faint">guidelines</span>{/if}
								</figcaption>
							</figure>
						{/each}
					</div>
				</div>
			</aside>
		</div>
	</main>
{/if}

{#snippet statusIcon(status: Step['status'])}
	<span class="absolute top-[2px] left-0 flex h-4 w-4 items-center justify-center bg-chrome">
		{#if status === 'active'}
			<svg class="spin" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
				<circle cx="7" cy="7" r="5.5" fill="none" style="stroke:var(--line-strong)" stroke-width="1.5" />
				<path d="M7 1.5a5.5 5.5 0 0 1 5.5 5.5" fill="none" style="stroke:var(--ink)" stroke-width="1.5" stroke-linecap="round" />
			</svg>
		{:else if status === 'done'}
			<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
				<circle cx="7" cy="7" r="7" style="fill:var(--ink)" />
				<path d="M4.2 7.2l1.9 1.9 3.8-4.1" fill="none" style="stroke:var(--on-ink)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		{:else}
			<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
				<circle cx="7" cy="7" r="6.25" fill="none" style="stroke:var(--line-strong)" stroke-width="1.5" />
				<path d="M4.5 7h5" style="stroke:var(--faint)" stroke-width="1.5" stroke-linecap="round" />
			</svg>
		{/if}
	</span>
{/snippet}
