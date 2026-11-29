<script lang="ts" module>
	import type { ButtonValue, CardValue, ColorValue, Conflict, Entry, FontFamilyValue, TextStyleValue } from '#lib/brand-json.ts';

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	type AnyEntry = Entry<any>;

	/** What the evidence drawer shows above the facts and the evidence. */
	type View =
		| { t: 'img'; src: string; cls: string }
		| { t: 'color'; hex: string }
		| { t: 'style'; v: TextStyleValue; text: string }
		| { t: 'family'; f: Entry<FontFamilyValue> }
		| { t: 'scale'; sizes: number[]; base: number }
		| { t: 'button'; b: Entry<ButtonValue> }
		| { t: 'card'; card: Entry<CardValue>; h?: Entry<TextStyleValue>; body?: Entry<TextStyleValue>; title: string; text: string }
		| { t: 'para'; text: string }
		| { t: 'voice'; trait: string; description: string; quotes: string[] }
		| { t: 'conflict'; x: Conflict }
		| { t: 'curve'; p: [number, number, number, number] };
	type Extra = { t: 'colorFacts'; x: Entry<ColorValue> } | { t: 'spec'; rows: [string, string][] } | { t: 'note'; text: string };
	type Sel = { kind: string; title: string; entry?: AnyEntry; conflict?: Conflict; view?: View; extra?: Extra };
</script>

<script lang="ts">
	import { readByModel, type Brand } from '#lib/brand-json.ts';
	import { at } from '#lib/at.ts';
	import Mark from './Mark.svelte';
	import Dot from './Dot.svelte';
	import Tile from './Tile.svelte';
	import FitText from './FitText.svelte';
	import Curve from './Curve.svelte';
	import ScaleBars from './ScaleBars.svelte';
	import Spec from './Spec.svelte';
	import BrandButton from './BrandButton.svelte';
	import CardRender from './CardRender.svelte';
	import {
		bezier,
		cap,
		fam,
		homeBody,
		host,
		isDarkHex,
		norm,
		onColor,
		palette,
		pathOf,
		pctx,
		pickHeadline,
		shortName,
		shortUsage,
		slugify,
		styleCss,
		svgData,
		sx
	} from './board.ts';

	let { brand, onShowLog }: { brand: Brand; onShowLog?: () => void } = $props();

	let sel = $state<Sel | null>(null);
	// The drawer is a dialog: it takes the focus when it opens and gives it back to the tile that opened it.
	let opener: HTMLElement | null = null;
	let closeButton: HTMLButtonElement | undefined = $state();
	const select = (s: Sel) => {
		if (!sel) opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		sel = s;
	};
	const close = () => {
		if (!sel) return;
		sel = null;
		opener?.focus();
		opener = null;
	};
	$effect(() => {
		if (sel) closeButton?.focus();
	});
	const id = $derived(brand.meta.id);
	const file = (f: string) => at(`/capture/api/${id}/files/${f}`);
	const c = $derived(palette(brand));

	$effect(() => {
		window.scrollTo(0, 0);
		const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
		window.addEventListener('keydown', k);
		return () => window.removeEventListener('keydown', k);
	});

	// The captured font files, registered with the browser directly (no CSS text built from captured values).
	$effect(() => {
		const faces: FontFace[] = [];
		const seen = new Set<string>();
		for (const f of brand.typography.families) {
			if (!f.value.cssFamily) continue;
			for (const ff of f.value.files) {
				const k = `${f.value.cssFamily}|${ff.weight}|${ff.style}`;
				if (seen.has(k)) continue;
				seen.add(k);
				try {
					const face = new FontFace(f.value.cssFamily, `url("${encodeURI(file(ff.file))}")`, { weight: ff.weight, style: ff.style, display: 'block' });
					document.fonts.add(face);
					face.load().catch(() => {});
					faces.push(face);
				} catch {
					// A descriptor the browser does not accept: that face is skipped.
				}
			}
		}
		return () => faces.forEach((face) => document.fonts.delete(face));
	});

	const sitePages = $derived(brand.meta.pages.filter((p) => p.kind === 'site').length);
	const guidePages = $derived(brand.meta.pages.length - sitePages);

	// ---------- selections ----------
	function selStyle(s: Entry<TextStyleValue>, text?: string) {
		const v = s.value;
		select({
			kind: 'Text style',
			title: s.label && s.source === 'both' ? `${s.role} · “${s.label}” in guidelines` : s.role,
			entry: s,
			view: { t: 'style', v, text: text || v.sample },
			extra: {
				t: 'spec',
				rows: [
					['Family', v.family],
					['Size', `${v.size}px`],
					['Weight', String(v.weight)],
					['Line height', v.lineHeight ? `${v.lineHeight}px (${(v.lineHeight / v.size).toFixed(2)})` : 'normal'],
					['Tracking', `${v.letterSpacing}em`],
					['Case', v.transform === 'none' ? 'as written' : v.transform],
					...(v.color ? ([['Colour', v.color]] as [string, string][]) : [])
				]
			}
		});
	}
	function selFamily(f: Entry<FontFamilyValue>) {
		select({
			kind: 'Typeface',
			title: f.value.family,
			entry: f,
			view: { t: 'family', f },
			extra: {
				t: 'spec',
				rows: [
					['Used for', f.value.usage],
					['Weights', f.value.weights.join(', ') || '—'],
					['Share', f.value.share ? `${pctx(f.value.share)} of text` : 'not rendered on site'],
					['Files', f.value.files.length ? `${f.value.files.length} captured` : 'none captured'],
					...(f.value.foundry ? ([['Foundry', f.value.foundry]] as [string, string][]) : [])
				]
			}
		});
	}
	const pickColor = (x: Entry<ColorValue>) =>
		select({ kind: 'Colour', title: x.value.name || cap(x.role), entry: x, view: { t: 'color', hex: x.value.hex }, extra: { t: 'colorFacts', x } });
	const buttonRows = (b: ButtonValue): [string, string][] => [
		['Fill', b.background || 'none'],
		['Text', `${b.color} · ${b.family} ${b.size}px / ${b.weight}`],
		['Border', b.borderColor ? `${b.borderWidth}px ${b.borderColor}` : 'none'],
		['Radius', b.radius >= 9999 ? 'pill' : `${b.radius}px`],
		['Size', `${b.height}px tall · ${b.paddingX}px side padding`],
		['Shadow', b.shadow || 'none']
	];
	const cardRows = (v: CardValue): [string, string][] => [
		['Fill', v.background || 'transparent'],
		['Border', v.borderColor ? `${v.borderWidth}px ${v.borderColor}` : 'none'],
		['Radius', `${v.radius}px`],
		['Padding', `${v.padding}px`],
		['Shadow', v.shadow || 'none'],
		['Sits on', v.canvas]
	];

	// ---------- logo ----------
	const primaryLogo = $derived(brand.logos.find((l) => l.role === 'primary logo') || brand.logos[0]);
	const markLogo = $derived(brand.logos.find((l) => l !== primaryLogo && l.value.kind === 'mark'));
	const logoCanvas = $derived(primaryLogo?.value.onDark && !isDarkHex(c.canvas) ? c.ink : c.canvas);
	const logoSrc = (l: Entry<{ svg?: string; file?: string; src: string }>) => (l.value.svg ? svgData(l.value.svg) : l.value.file ? file(l.value.file) : l.value.src);

	// ---------- typography ----------
	const siteStyles = $derived(brand.typography.styles.filter((s) => !s.role.startsWith('guide:')));
	const h1 = $derived(siteStyles.find((s) => s.role === 'Heading 1'));
	const bodyStyle = $derived(siteStyles.find((s) => s.role === 'Body'));
	const eyebrow = $derived(siteStyles.find((s) => s.role === 'Eyebrow'));
	const headline = $derived(pickHeadline(brand, h1));
	const bodyText = $derived(homeBody(brand)[0] || bodyStyle?.value.sample || '');
	const fams = $derived(brand.typography.families.slice(0, 3));

	// ---------- colours ----------
	const seen = $derived(brand.colors.filter((x) => x.value.share > 0));
	const declaredOnly = $derived(brand.colors.filter((x) => x.source === 'declared' && x.role !== 'gradient'));
	const total = $derived(seen.reduce((s, x) => s + x.value.share, 0) || 1);
	const bar = $derived([...seen].sort((a, b) => b.value.share - a.value.share));

	// ---------- components ----------
	const b1 = $derived(brand.components.buttons[0]);
	const b2 = $derived(brand.components.buttons[1]);
	const card = $derived(brand.components.card);
	const cardH = $derived(brand.typography.styles.find((s) => s.role === 'Heading 4') || brand.typography.styles.find((s) => s.role === 'Heading 3'));
	const cardBodyStyle = $derived(brand.typography.styles.find((s) => s.role === 'Body'));
	const cardTitle = $derived.by(() => {
		const hero = pickHeadline(brand, brand.typography.styles.find((s) => s.role === 'Heading 1'));
		const near = (x: Entry<string>) => Math.abs((parseFloat(x.evidence[0]?.where.match(/(\d+)px/)?.[1] || '0') || 0) - (cardH?.value.size || 20));
		return [...brand.copy.headlines].filter((x) => x.value !== hero && x.value.length > 12 && x.value.length < 64).sort((a, b) => near(a) - near(b))[0]?.value || brand.meta.name;
	});
	const cardText = $derived(homeBody(brand)[1] || brand.copy.body.map((x) => x.value).find((t) => t.length > 50 && t.length < 200) || '');

	// ---------- imagery, voice, motion ----------
	const imgs = $derived(brand.assets.images.slice(0, 3));
	const voice = $derived(brand.voice.slice(0, 4));
	const quoteStyle = $derived(brand.typography.styles.find((s) => s.role === 'Heading 1') || brand.typography.styles.find((s) => s.role === 'Body'));
	const qCss = (size: number) =>
		quoteStyle
			? sx({ fontFamily: fam(quoteStyle.value.cssFamily, quoteStyle.value.family), letterSpacing: `${Math.min(0, quoteStyle.value.letterSpacing / 2)}em`, fontSize: size, lineHeight: 1.3, fontWeight: quoteStyle.value.weight })
			: sx({ fontSize: size });
	const durations = $derived(brand.motion.durations);
	const easing = $derived(brand.motion.easings[0]);
	const mainDuration = $derived(durations.find((x) => x.role === 'standard') || durations[0]);
	const curve = $derived(easing ? bezier(easing.value.value) : null);

	// ---------- drawer ----------
	const thumbs = $derived(new Map(brand.meta.pages.map((p) => [norm(p.url), p])));
	const evidence = $derived(sel?.entry?.evidence || sel?.conflict?.evidence || []);
	const hexesOf = (s?: string) => s?.match(/#[0-9A-F]{6}/gi) || [];
</script>

<a href="#board" class="sr-only z-50 rounded-[7px] bg-ink px-3 py-2 text-[12px] text-tile focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to the board</a>
<div class="flex min-h-screen flex-col">
	<header class="flex h-12 shrink-0 items-center justify-between gap-4 px-4">
		<div class="flex min-w-0 items-center gap-3">
			<Mark />
			<span class="text-faint">/</span>
			<h1 class="truncate text-[13px] font-medium text-ink">{brand.meta.name}</h1>
			<a href={brand.meta.url} target="_blank" rel="noreferrer" class="truncate text-[13px] text-muted hover:text-ink-2">{host(brand.meta.url)}</a>
			{#if brand.meta.guidelineUrl}
				<a href={brand.meta.guidelineUrl} target="_blank" rel="noreferrer" class="hidden truncate text-[13px] text-muted hover:text-ink-2 md:inline">+ {host(brand.meta.guidelineUrl)}</a>
			{/if}
		</div>
		<div class="flex shrink-0 items-center gap-5">
			<span class="label hidden xl:inline">
				{sitePages} site pages{guidePages ? ` · ${guidePages} guideline pages` : ''} · {(brand.meta.durationMs / 1000).toFixed(0)}s · {readByModel(brand.meta.analysis) ? 'analysed by a model' : 'measured only'}
			</span>
			<span class="label hidden items-center gap-3 lg:flex">
				<span class="flex items-center gap-1.5"><Dot s="observed" /> site</span>
				<span class="flex items-center gap-1.5"><Dot s="declared" /> guidelines</span>
				<span class="flex items-center gap-1.5"><Dot s="both" /> both</span>
			</span>
			{#if onShowLog}
				<button onclick={onShowLog} class="text-[12px] text-ink-2 hover:text-ink">Process</button>
			{/if}
			<a href={at(`/capture/api/${id}`)} download="{slugify(brand.meta.name)}-brand.json" class="text-[12px] text-ink-2 hover:text-ink">brand.json</a>
			<a href={at('/capture')} class="flex h-7 items-center rounded-[7px] bg-ink px-3 text-[12px] font-medium text-on-ink hover:opacity-90">New capture</a>
		</div>
	</header>

	<main id="board" tabindex="-1" class="board px-2 pb-2 outline-none">
		<!-- Logo -->
		<Tile area="logo" label="Logo" canvas={logoCanvas} meta={primaryLogo ? logoMeta : undefined}>
			<div class="flex h-full flex-col">
				<button
					class="hit -mx-1 flex min-h-0 flex-1 items-center justify-center rounded-[8px] px-1"
					onclick={() => primaryLogo && select({ kind: 'Logo', title: primaryLogo.label || 'Primary logo', entry: primaryLogo, view: { t: 'img', src: logoSrc(primaryLogo), cls: 'max-h-24 max-w-full' } })}
				>
					{#if primaryLogo}
						<img src={logoSrc(primaryLogo)} alt="{brand.meta.name} logo" class="max-h-[38%] max-w-[64%] object-contain" />
					{:else}
						<span class="text-[28px] font-semibold" style="color:{c.ink}">{brand.meta.name}</span>
					{/if}
				</button>
				<div class="flex items-end justify-between gap-2">
					<div class="flex items-center gap-2">
						{#if markLogo}
							<button
								class="hit flex h-9 w-9 items-center justify-center rounded-[8px]"
								style="box-shadow:inset 0 0 0 1px {isDarkHex(logoCanvas) ? 'rgba(255,255,255,.15)' : 'rgba(0,0,0,.08)'}"
								onclick={() => select({ kind: 'Logo', title: markLogo!.label || 'Logomark', entry: markLogo, view: { t: 'img', src: logoSrc(markLogo!), cls: 'h-20' } })}
								title="Logomark"
							>
								<img src={logoSrc(markLogo)} alt="" class="h-5 w-5 object-contain" />
							</button>
						{/if}
						{#if brand.assets.favicon}
							<span class="flex h-9 w-9 items-center justify-center rounded-[8px] bg-white" title="Favicon" style="box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)">
								<img src={file(brand.assets.favicon)} alt="favicon" class="h-5 w-5 object-contain" />
							</span>
						{/if}
					</div>
					<span class="label truncate" style={isDarkHex(logoCanvas) ? 'color:rgba(255,255,255,.55)' : undefined}>
						{primaryLogo?.value.svg ? 'SVG' : primaryLogo ? 'image' : 'not found'}{brand.assets.favicon ? ' · favicon' : ''}
					</span>
				</div>
			</div>
		</Tile>

		<!-- Typography -->
		<Tile area="spec" label="Typography" canvas={c.canvas} meta="{fams.length} {fams.length === 1 ? 'family' : 'families'}">
			<div class="flex h-full flex-col" style="color:{c.ink}">
				<div class="flex min-h-0 flex-1 flex-col gap-3.5 overflow-hidden px-2 pt-2 pb-4 lg:px-6">
					{#if eyebrow}
						<button class="hit mt-auto shrink-0 self-start rounded-[4px] text-left" onclick={() => selStyle(eyebrow!)} style={sx({ ...styleCss(eyebrow.value), color: c.primary || c.ink, opacity: 0.9 })}>
							{eyebrow.value.sample.slice(0, 40)}
						</button>
					{/if}
					{#if h1}
						<div class="flex min-h-0 items-end {eyebrow ? 'max-h-[62%] flex-1' : 'flex-1'}">
							<FitText max={h1.value.size} style={sx({ ...styleCss(h1.value), textWrap: 'balance' })} onclick={() => selStyle(h1!, headline)}>{headline}</FitText>
						</div>
					{/if}
					{#if bodyStyle}
						<button class="hit clamp2 -mx-1 max-w-[62ch] shrink-0 rounded-[4px] px-1 text-left" onclick={() => selStyle(bodyStyle!, bodyText)} style={sx({ ...styleCss(bodyStyle.value, 20), opacity: 0.82, textWrap: 'pretty' })}>
							{bodyText}
						</button>
					{/if}
				</div>
				<div
					class="grid shrink-0 grid-cols-1 gap-2 pt-3 sm:grid-cols-[repeat(var(--n),minmax(0,1fr))]"
					style="--n:{Math.max(fams.length, 1)};border-top:1px solid {isDarkHex(c.canvas) ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.08)'}"
				>
					{#each fams as f (f.id)}
						<button class="hit -m-1.5 flex min-w-0 items-end gap-3 rounded-[6px] p-1.5 text-left" onclick={() => selFamily(f)}>
							<span style={sx({ fontFamily: fam(f.value.cssFamily, f.value.family), fontSize: 40, lineHeight: 1, fontWeight: f.value.weights.includes(400) ? 400 : f.value.weights[0] })}>Aa</span>
							<span class="min-w-0 pb-0.5">
								<span class="flex items-center gap-1.5 truncate text-[12px] font-medium" style="color:{c.ink}">{f.value.family} <Dot s={f.source} dark={isDarkHex(c.canvas)} /></span>
								<span class="block truncate text-[11px]" style="color:{c.ink};opacity:.55">{shortUsage(f.value.usage)} · {f.value.weights.join(' ')}</span>
							</span>
						</button>
					{/each}
				</div>
			</div>
		</Tile>

		<!-- Colour -->
		<Tile area="col" label="Colour" meta="{seen.length} measured{declaredOnly.length ? ` · ${declaredOnly.length} declared only` : ''}">
			<div class="flex h-full flex-col">
				<div class="flex h-9 shrink-0 overflow-hidden rounded-[7px]" style="outline:1px solid rgba(0,0,0,.08);outline-offset:-1px">
					{#each bar as x (x.id)}
						<button
							title="{x.value.hex} · {pctx(x.value.share)}"
							aria-label={x.value.hex}
							onclick={() => pickColor(x)}
							class="h-full transition-opacity hover:opacity-85"
							style="background:{x.value.hex};width:{(x.value.share / total) * 100}%;min-width:3px;box-shadow:inset -1px 0 0 rgba(0,0,0,.07)"
						></button>
					{/each}
				</div>
				<div class="label mt-1 mb-2 flex justify-between">
					<span>share of screen</span>
					<span class="num">{pctx(bar[0]?.value.share || 0)} {bar[0]?.value.hex}</span>
				</div>
				<ul class="scroll-quiet -mx-1.5 min-h-0 flex-1 overflow-auto">
					{#each seen.slice(0, 11) as x (x.id)}
						<li>
							<button onclick={() => pickColor(x)} class="hit flex w-full items-center gap-2.5 rounded-[7px] px-1.5 py-[3px] text-left">
								<span class="h-[26px] w-[26px] shrink-0 rounded-[6px]" style="background:{x.value.hex};box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)"></span>
								<span class="min-w-0 flex-1">
									<span class="flex items-center gap-1.5 truncate text-[12px] leading-4 text-ink">{x.value.name || cap(x.role)} <Dot s={x.source} /></span>
									<span class="block truncate text-[11px] leading-[14px] text-muted"><span class="num">{x.value.hex}</span>{x.value.name ? ` · ${x.role}` : ''}</span>
								</span>
								<span class="num shrink-0 text-muted">{pctx(x.value.share)}</span>
							</button>
						</li>
					{/each}
				</ul>
				{#if declaredOnly.length}
					<div class="mt-1 shrink-0 border-t border-line pt-2">
						<div class="label mb-1.5">In the guidelines, not seen on the site</div>
						<div class="flex flex-wrap gap-1">
							{#each declaredOnly as x (x.id)}
								<button
									title="{x.value.name} {x.value.hex}"
									aria-label={x.value.hex}
									onclick={() => pickColor(x)}
									class="hit h-5 w-5 rounded-[5px]"
									style="background:{x.value.hex};box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)"
								></button>
							{/each}
						</div>
					</div>
				{/if}
			</div>
		</Tile>

		<!-- Type scale -->
		<Tile area="scale" label="Type scale" meta={brand.typography.scale ? `${brand.typography.scale.value.ratioName.toLowerCase()} · ${brand.typography.scale.value.ratio}` : undefined}>
			<div class="flex h-full flex-col">
				<ul class="-mx-1.5 flex min-h-0 flex-1 flex-col justify-between overflow-hidden">
					{#each siteStyles.slice(0, 8) as s (s.id)}
						<li class="min-h-0">
							<button onclick={() => selStyle(s)} class="hit flex w-full items-baseline gap-2 rounded-[6px] px-1.5 py-0.5 text-left">
								<span class="label w-[62px] shrink-0 truncate">{s.role}</span>
								<span class="min-w-0 flex-1 truncate text-ink" style={sx({ ...styleCss(s.value, 30), lineHeight: 1.15 })}>
									{s.role === 'Button' || s.role === 'Link' ? s.value.sample : s.value.transform === 'uppercase' ? s.value.sample.slice(0, 18) : 'Ag'}
								</span>
								<span class="num flex shrink-0 items-center gap-1.5 text-muted">
									{s.value.size}{s.value.lineHeight ? `/${Math.round(s.value.lineHeight)}` : ''} · {s.value.weight}
									<Dot s={s.source} />
								</span>
							</button>
						</li>
					{/each}
				</ul>
				{#if brand.typography.scale}
					{@const sc = brand.typography.scale}
					<button
						onclick={() => select({ kind: 'Type scale', title: `${sc.value.sizes.length} sizes, ratio ${sc.value.ratio}`, entry: sc, view: { t: 'scale', sizes: sc.value.sizes, base: sc.value.base } })}
						class="hit -mx-1 mt-2 shrink-0 rounded-[6px] border-t border-line px-1 pt-2 text-left"
					>
						<ScaleBars sizes={sc.value.sizes} base={sc.value.base} />
					</button>
				{/if}
			</div>
		</Tile>

		<!-- Components -->
		<Tile area="comp" label="Components" canvas={c.canvas} meta={brand.shape.baseUnit ? `${brand.shape.baseUnit}px grid` : undefined}>
			<div class="flex h-full flex-col gap-3" style="color:{c.ink}">
				<div class="flex flex-wrap items-center gap-2.5">
					{#each [b1, b2].filter(Boolean) as b (b!.id)}
						<BrandButton b={b!} onclick={() => select({ kind: 'Button', title: cap(b!.role), entry: b, view: { t: 'button', b: b! }, extra: { t: 'spec', rows: buttonRows(b!.value) } })} />
					{/each}
					{#if !b1}<span class="text-[12px] opacity-60">No filled buttons found</span>{/if}
				</div>
				<div class="flex min-h-0 flex-1 items-center">
					{#if card}
						<CardRender
							{card}
							h={cardH}
							body={cardBodyStyle}
							title={cardTitle}
							text={cardText}
							ink={c.ink}
							onclick={() => select({ kind: 'Card', title: 'Card', entry: card!, view: { t: 'card', card: card!, h: cardH, body: cardBodyStyle, title: cardTitle, text: cardText }, extra: { t: 'spec', rows: cardRows(card!.value) } })}
						/>
					{/if}
				</div>
				{#if brand.shape.radii.length}
					<div class="flex shrink-0 items-center gap-2">
						{#each brand.shape.radii as r (r.id)}
							<button
								title={r.value.px >= 9999 ? 'pill' : `${r.value.px}px`}
								onclick={() => select({ kind: 'Corner radius', title: r.value.px >= 9999 ? 'Pill' : `${r.value.px}px`, entry: r })}
								class="hit flex items-center gap-1.5 rounded-[4px]"
							>
								<span class="h-4 w-6" style="border-top:1.5px solid {c.ink};border-left:1.5px solid {c.ink};border-top-left-radius:{Math.min(r.value.px, 14)}px;opacity:.55"></span>
								<span class="num" style="color:{c.ink};opacity:.6">{r.value.px >= 9999 ? 'pill' : r.value.px}</span>
							</button>
						{/each}
					</div>
				{/if}
			</div>
		</Tile>

		<!-- Imagery -->
		<Tile area="img" label="Imagery" meta={imgs.length ? `${brand.assets.images.length} key images` : undefined}>
			<div class="-mx-3.5 -mb-3 flex h-full flex-col">
				{#if imgs.length}
					<div class="grid min-h-0 flex-1 grid-cols-[2fr_1fr] grid-rows-2 gap-[3px]">
						{#each imgs as x, i (x.id)}
							<button
								onclick={() =>
									select({
										kind: 'Image',
										title: x.value.alt || 'Key image',
										entry: x,
										view: { t: 'img', src: file(x.value.file), cls: 'w-full rounded-[8px]' },
										extra: brand.imagery ? { t: 'note', text: brand.imagery.value.summary } : undefined
									})}
								class="group relative overflow-hidden {i === 0 ? 'row-span-2' : ''} {imgs.length === 1 ? 'col-span-2' : ''} {imgs.length === 2 && i === 1 ? 'row-span-2' : ''}"
							>
								<img src={file(x.value.file)} alt={x.value.alt} class="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.03]" />
							</button>
						{/each}
					</div>
				{:else}
					{@render empty('No large images on the pages we read.')}
				{/if}
				<button
					class="hit shrink-0 border-t border-line px-3.5 py-2.5 text-left"
					onclick={() => brand.imagery && select({ kind: 'Imagery', title: 'Imagery style', entry: brand.imagery, view: { t: 'para', text: brand.imagery.value.summary } })}
				>
					{#if brand.imagery}
						<div class="flex flex-wrap gap-1">
							{#each brand.imagery.value.attributes.slice(0, 5) as a (a)}
								<span class="rounded-[4px] bg-line px-1.5 text-[11px] leading-[18px] text-ink-2">{a}</span>
							{/each}
						</div>
					{:else}
						<span class="label">Imagery description needs a model</span>
					{/if}
				</button>
			</div>
		</Tile>

		<!-- Open questions -->
		<Tile area="q" label="Open questions" meta={brand.conflicts.length ? String(brand.conflicts.length) : undefined}>
			{#if brand.conflicts.length}
				<ul class="scroll-quiet -mx-1.5 h-full space-y-1 overflow-auto">
					{#each brand.conflicts as x (x.id)}
						<li>
							<button onclick={() => select({ kind: 'Open question', title: cap(x.topic), conflict: x, view: { t: 'conflict', x } })} class="hit flex w-full gap-2.5 rounded-[7px] px-1.5 py-1 text-left">
								{@render conflictGlyph(x)}
								<span class="text-[12px] leading-[17px] text-ink-2">{x.question}</span>
							</button>
						</li>
					{/each}
				</ul>
			{:else}
				{@render empty(
					brand.meta.guidelineUrl ? 'Guidelines and live site agree on everything we measured.' : 'Add a guideline URL to compare what the brand declares with what the site does.'
				)}
			{/if}
		</Tile>

		<!-- Voice -->
		{#if voice.length}
			<Tile area="voice" label="Voice" meta="{brand.voice.length} traits · quotes verified against the site">
				<div class="grid h-full gap-4" style="grid-template-columns:repeat({voice.length},minmax(0,1fr))">
					{#each voice as t (t.id)}
						<button
							onclick={() =>
								select({ kind: 'Voice trait', title: t.value.trait, entry: t, view: { t: 'voice', trait: t.value.trait, description: t.value.description, quotes: t.value.quotes.map((q) => q.text) } })}
							class="hit -m-1.5 flex min-h-0 flex-col rounded-[8px] p-1.5 text-left"
						>
							<span class="text-[13px] font-medium text-ink">{t.value.trait}</span>
							<span class="clamp2 mt-0.5 text-[11.5px] leading-[16px] text-muted">{t.value.description}</span>
							<span class="mt-2.5 overflow-hidden text-ink" style="{qCss(15)};color:{c.ink}"><span class="clamp3">“{t.value.quotes[0].text}”</span></span>
						</button>
					{/each}
				</div>
			</Tile>
		{:else}
			<Tile area="voice" label="Voice" meta="trait analysis needs a model">
				<div class="grid h-full grid-cols-2 content-start gap-x-5 gap-y-3">
					{#each brand.copy.headlines.slice(0, 4) as l (l.id)}
						<button onclick={() => select({ kind: 'Copy', title: 'Headline', entry: l })} class="hit clamp3 -m-1 rounded-[6px] p-1 text-left text-ink" style={qCss(16)}>“{l.value}”</button>
					{/each}
				</div>
			</Tile>
		{/if}

		<!-- Signature moves -->
		<Tile area="moves" label="Signature moves" meta={readByModel(brand.meta.analysis) ? undefined : 'derived from measurements'}>
			{#if brand.signatureMoves.length}
				<ol class="scroll-quiet -mx-1.5 h-full space-y-2 overflow-auto">
					{#each brand.signatureMoves.slice(0, 5) as x, i (x.id)}
						<li>
							<button
								onclick={() => select({ kind: 'Signature move', title: x.value.title, entry: x, view: { t: 'para', text: x.value.description } })}
								class="hit flex w-full gap-2.5 rounded-[7px] px-1.5 py-0.5 text-left"
							>
								<span class="num pt-[2px] text-faint">{String(i + 1).padStart(2, '0')}</span>
								<span class="min-w-0">
									<span class="block text-[13px] leading-[18px] text-ink">{x.value.title}</span>
									<span class="clamp2 block text-[11.5px] leading-[16px] text-muted">{x.value.description}</span>
								</span>
							</button>
						</li>
					{/each}
				</ol>
			{:else}
				{@render empty('Not enough signal to name signature moves.')}
			{/if}
		</Tile>

		<!-- Motion -->
		<Tile area="motion" label="Motion" meta={easing?.value.name}>
			{#if durations.length}
				<div class="flex h-full items-center gap-3">
					{#if curve && easing}
						<button onclick={() => select({ kind: 'Easing', title: easing.value.name || 'Easing', entry: easing, view: { t: 'curve', p: curve } })} class="hit shrink-0 rounded-[6px]" title={easing.value.value}>
							<Curve p={curve} />
						</button>
					{/if}
					<div class="flex min-w-0 flex-1 flex-col gap-1.5">
						<div class="relative h-4 overflow-hidden rounded-full bg-line">
							<span
								class="motion-dot absolute top-1/2 -mt-[5px] h-2.5 w-2.5 rounded-full"
								style="background:{c.primary || 'var(--ink)'};left:4px;animation:bo-travel {Math.max(mainDuration?.value.ms || 300, 200) * 2.2}ms {easing?.value.value || 'ease'} infinite alternate"
							></span>
						</div>
						<div class="flex flex-wrap gap-x-2 gap-y-0.5">
							{#each durations as x (x.id)}
								<button onclick={() => select({ kind: 'Duration', title: x.value.value, entry: x })} class="hit num rounded-[4px] text-ink-2" title={x.value.name}>
									{x.value.value}<span class="text-faint">{' ' + shortName(x.value.name)}</span>
								</button>
							{/each}
						</div>
					</div>
				</div>
			{:else}
				{@render empty('No transitions or animations detected.')}
			{/if}
		</Tile>
	</main>

	<!-- Evidence drawer -->
	<div
		onclick={close}
		role="presentation"
		class="fixed inset-0 z-30 bg-black/10 transition-opacity duration-200 motion-reduce:transition-none {sel ? 'opacity-100' : 'pointer-events-none opacity-0'}"
	></div>
	<div
		role="dialog"
		aria-modal="true"
		aria-label={sel ? `${sel.kind}: ${sel.title}` : 'Evidence'}
		inert={!sel}
		class="fixed top-2 right-2 bottom-2 z-40 flex w-[400px] max-w-[calc(100vw-16px)] flex-col rounded-[12px] bg-tile shadow-[0_24px_60px_-20px_rgba(0,0,0,.35),0_0_0_1px_rgba(0,0,0,.06)] transition-[transform,opacity] duration-300 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none {sel
			? 'translate-x-0 opacity-100'
			: 'pointer-events-none translate-x-6 opacity-0'}"
	>
		{#if sel}
			{@const e = sel.entry}
			<div class="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
				<div class="min-w-0">
					<div class="label">{sel.kind}</div>
					<div class="mt-0.5 text-[16px] leading-[22px] font-medium text-ink">{sel.title}</div>
				</div>
				<button bind:this={closeButton} onclick={close} class="-mr-1.5 flex h-7 w-7 items-center justify-center rounded-[7px] text-muted hover:bg-line hover:text-ink focus-visible:outline-2 focus-visible:outline-ink" aria-label="Close">
					<svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></svg>
				</button>
			</div>
			<div class="scroll-quiet flex-1 space-y-5 overflow-auto px-5 pb-5">
				{#if sel.view}<div>{@render view(sel.view)}</div>{/if}
				{#if e}
					<dl class="grid grid-cols-3 gap-2">
						<div class="min-w-0 rounded-[8px] bg-chrome px-2.5 py-2">
							<dt class="label">Role</dt>
							<dd class="mt-0.5 truncate text-[12px] text-ink">{e.role.replace(/^guide: /, '')}</dd>
						</div>
						<div class="min-w-0 rounded-[8px] bg-chrome px-2.5 py-2">
							<dt class="label">Source</dt>
							<dd class="mt-0.5 flex items-center gap-1.5 truncate text-[12px] text-ink">
								<Dot s={e.source} />{e.source === 'both' ? 'guidelines + site' : e.source === 'declared' ? 'guidelines' : e.source === 'generated' ? 'generated' : 'live site'}
							</dd>
						</div>
						<div class="min-w-0 rounded-[8px] bg-chrome px-2.5 py-2">
							<dt class="label">Confidence</dt>
							<dd class="mt-0.5 flex items-center gap-1.5 truncate text-[12px] text-ink">
								<span class="h-1 w-10 overflow-hidden rounded-full bg-[#ececec]"><span class="block h-full bg-ink" style="width:{Math.round(e.confidence * 100)}%"></span></span>
								<span class="num">{Math.round(e.confidence * 100)}</span>
							</dd>
						</div>
					</dl>
				{/if}
				{#if e?.label}<p class="-mt-2 text-[12px] text-muted">{e.label}</p>{/if}
				{#if sel.extra}{@render extra(sel.extra)}{/if}
				{#if evidence.length}
					<div>
						<div class="label mb-2">Evidence</div>
						<ul class="space-y-2">
							{#each evidence as ev, i (i)}
								{@const page = thumbs.get(norm(ev.page))}
								<li class="hairline flex gap-3 rounded-[9px] p-2">
									{#if page}
										<a href={file(page.screenshot)} target="_blank" rel="noreferrer" class="hairline h-12 w-[76px] shrink-0 overflow-hidden rounded-[5px] bg-chrome" title="Open full-page screenshot">
											<img src={file(page.thumb)} alt="" class="h-full w-full object-cover object-top" />
										</a>
									{/if}
									<div class="min-w-0 text-[12px] leading-[17px]">
										<a href={ev.page} target="_blank" rel="noreferrer" class="block truncate text-ink underline-offset-2 hover:underline">{pathOf(ev.page)}</a>
										<div class="break-words text-ink-2">{ev.where}</div>
										{#if ev.count || ev.share}
											<div class="num text-muted">
												{ev.count ? `${ev.count}× seen` : ''}{ev.count && ev.share ? ' · ' : ''}{ev.share ? `${pctx(ev.share)} of page` : ''}
											</div>
										{/if}
									</div>
								</li>
							{/each}
						</ul>
					</div>
				{/if}
			</div>
		{/if}
	</div>
</div>

{#snippet logoMeta()}
	<Dot s={primaryLogo!.source} dark={isDarkHex(logoCanvas)} />
{/snippet}

{#snippet empty(text: string)}
	<div class="flex h-full items-center justify-center px-6 text-center text-[12px] leading-[17px] text-muted">{text}</div>
{/snippet}

{#snippet conflictGlyph(x: Conflict)}
	{@const hexes = hexesOf([x.declared, x.observed].filter(Boolean).join(' '))}
	{#if x.topic === 'colour' && hexes.length}
		<span class="mt-[2px] flex shrink-0">
			{#each hexes.slice(0, 3) as h, i (i)}
				<span class="-ml-1 h-3.5 w-3.5 rounded-[4px] ring-2 ring-white first:ml-0" style="background:{h};box-shadow:inset 0 0 0 1px rgba(0,0,0,.1)"></span>
			{/each}
		</span>
	{:else}
		<span class="mt-[1px] flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] bg-line text-[10px] font-medium text-ink-2">{x.topic === 'type' ? 'Aa' : '?'}</span>
	{/if}
{/snippet}

{#snippet view(v: View)}
	{#if v.t === 'img'}
		<img src={v.src} alt="" class={v.cls} />
	{:else if v.t === 'color'}
		<div class="flex h-28 items-end rounded-[10px] p-3" style="background:{v.hex};box-shadow:inset 0 0 0 1px rgba(0,0,0,.08);color:{onColor(v.hex)}">
			<span class="num text-[13px]">{v.hex}</span>
		</div>
	{:else if v.t === 'style'}
		<div class="hairline overflow-hidden rounded-[10px] bg-chrome p-4">
			<div style={sx(styleCss(v.v, 40))} class="clamp3 text-ink">{v.text}</div>
		</div>
	{:else if v.t === 'family'}
		<div class="hairline rounded-[10px] bg-chrome p-4 text-ink" style="font-family:{fam(v.f.value.cssFamily, v.f.value.family)}">
			<div style="font-size:64px;line-height:1">Aa</div>
			<div class="mt-3 text-[15px] leading-[22px] break-words">ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 &amp;?!</div>
			<div class="mt-3 flex flex-wrap gap-x-4 gap-y-1">
				{#each v.f.value.weights as w (w)}
					<span style="font-weight:{w}" class="text-[15px]">{w}</span>
				{/each}
			</div>
		</div>
	{:else if v.t === 'scale'}
		<ScaleBars sizes={v.sizes} base={v.base} tall />
	{:else if v.t === 'button'}
		<div class="flex justify-center rounded-[10px] p-6" style="background:{c.canvas}"><BrandButton b={v.b} /></div>
	{:else if v.t === 'card'}
		<div class="rounded-[10px] p-5" style="background:{v.card.value.canvas}">
			<CardRender card={v.card} h={v.h} body={v.body} title={v.title} text={v.text} ink={c.ink} />
		</div>
	{:else if v.t === 'para'}
		<p class="text-[14px] leading-[21px] text-ink">{v.text}</p>
	{:else if v.t === 'voice'}
		<div class="space-y-3">
			<p class="text-[13px] leading-[19px] text-ink-2">{v.description}</p>
			{#each v.quotes as q, i (i)}
				<blockquote class="border-l-2 border-ink pl-3 text-ink" style={qCss(16)}>“{q}”</blockquote>
			{/each}
		</div>
	{:else if v.t === 'conflict'}
		<div class="space-y-3">
			<p class="text-[14px] leading-[21px] text-ink">{v.x.question}</p>
			{#if v.x.declared || v.x.observed}
				<div class="grid grid-cols-2 gap-2">
					{#each [['Guidelines', v.x.declared], ['Live site', v.x.observed]] as [k, val] (k)}
						<div class="hairline rounded-[8px] p-2.5">
							<div class="label mb-1.5">{k}</div>
							{#if val}
								{#if hexesOf(val).length}
									<div class="flex flex-wrap gap-1">
										{#each hexesOf(val) as h (h)}
											<span title={h} class="h-6 w-6 rounded-[5px]" style="background:{h};box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)"></span>
										{/each}
									</div>
								{:else}
									<span class="text-[13px] text-ink">{val}</span>
								{/if}
							{:else}
								<span class="text-[12px] text-muted">not stated</span>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{:else if v.t === 'curve'}
		<Curve p={v.p} big />
	{/if}
{/snippet}

{#snippet extra(x: Extra)}
	{#if x.t === 'spec'}
		<Spec rows={x.rows} />
	{:else if x.t === 'note'}
		<p class="text-[12px] leading-[18px] text-ink-2">{x.text}</p>
	{:else if x.t === 'colorFacts'}
		{@const u = x.x.value.usage}
		{@const tot = u.background + u.text + u.border + u.graphic}
		{#if tot}
			<div class="space-y-1">
				<div class="label">Used as</div>
				{#each (['background', 'text', 'border', 'graphic'] as const).filter((k) => u[k] > 0) as k (k)}
					<div class="flex items-center gap-2 text-[12px] text-ink-2">
						<span class="w-20">{k}</span>
						<span class="h-1.5 flex-1 overflow-hidden rounded-full bg-[#efefef]"><span class="block h-full bg-ink" style="width:{(u[k] / tot) * 100}%"></span></span>
						<span class="num w-10 text-right text-muted">{Math.round((u[k] / tot) * 100)}%</span>
					</div>
				{/each}
			</div>
		{/if}
	{/if}
{/snippet}
