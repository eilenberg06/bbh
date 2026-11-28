import { STEPS, type Draft, type FontFace, type Option, type OptionStep, type Step, type StepValue } from '#lib/brand.ts';
import { STEP_NAMES, bezier, copyOf, decided, describe, type Copy } from '#lib/components/brand/kit.ts';
import { lookOf, type Look } from '#lib/theme.ts';
import { finished } from '../board.ts';
import { clip, esc, fontsLink, hex, varsOf, type Mode } from './html.ts';

export { contactSheet } from './sheet.ts';

/**
 * The compact previews: one small HTML document per step (and one for the brand so far) for a
 * client that cannot open our pages and has to show the options some other way, usually by
 * writing the document out again as an artifact. So it is written to be copied: plain HTML and
 * one `<style>` block, no scripts, short class names, no value that is not shown, colours as hex,
 * and fonts from one Google Fonts stylesheet (a face from the brand's own files is named and falls
 * back, since a copied document cannot load from this server). Light and dark are both on the
 * page, side by side where there is room and one above the other on a phone, so nobody has to
 * switch anything. The full page (`/brand/standalone/...`) stays for clients that can show it.
 *
 * The steps about words (values, voice, imagery) are shown once, in the brand's look so far; the
 * page follows the reader's light or dark setting there, as the mode does not change the choice.
 */

export type PreviewPage = 'brand' | Step;

const CSS = `*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 var(--fb)}main{max-width:1180px;margin:auto;padding:20px 16px 32px}h1,h2,h3,.h{font-family:var(--fh);font-weight:var(--hw);line-height:1.2;margin:0}h1{font-size:26px}h2{font-size:19px;display:flex;gap:8px;align-items:center}h3{font-size:16px;margin-top:20px}p,ol,ul,dl,dd{margin:0}.k,.t{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--mf)}.t{font-size:11px}.s,.x{color:var(--mf);font-size:14px}.x{font-size:13px}.g{display:grid;gap:12px;margin-top:16px}@media(min-width:1000px){.g{grid-template-columns:repeat(3,minmax(0,1fr))}}.o{border:1px solid var(--bd);border-radius:10px;padding:14px;display:grid;gap:10px;align-content:start;container-type:inline-size;min-width:0}.n{display:inline-grid;place-items:center;flex:none;width:24px;height:24px;border-radius:50%;background:var(--fg);color:var(--bg);font:600 13px/1 var(--fb)}.m{display:grid;gap:8px}@container (min-width:420px){.m{grid-template-columns:1fr 1fr}}.p{background:var(--bg);color:var(--fg);font-family:var(--fb);border:1px solid var(--bd);border-radius:8px;padding:10px;display:grid;gap:8px;align-content:start;min-width:0}.c{background:var(--cd);color:var(--cf);border:var(--bw) solid var(--bd);border-radius:var(--r);box-shadow:var(--s2);padding:12px;display:grid;gap:8px}.c .h{font-size:16px}.l{font-size:22px}.b,.u{display:inline-block;border-radius:calc(var(--r)*.8);padding:5px 11px;font-size:13px;font-weight:500;border:var(--bw) solid var(--pr);background:var(--pr);color:var(--pf);box-shadow:var(--s1)}.u{background:var(--bg);color:var(--fg);border-color:var(--bd)}.i{display:block;border:var(--bw) solid var(--in);border-radius:calc(var(--r)*.8);padding:5px 9px;font-size:13px;color:var(--mf);background:var(--bg)}.q{display:inline-block;font-size:11px;font-weight:500;padding:1px 7px;border-radius:calc(var(--r)*.6);background:var(--se);color:var(--sf)}.y{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.mo{font:12px/1.4 var(--fm);color:var(--mf);overflow-wrap:anywhere}dt{font-weight:600;font-size:14px;margin-top:6px}dd{color:var(--mf);font-size:13px}li{margin-top:8px}`;

/** Extra rules, only on the pages that use them. */
const EXTRA: Partial<Record<PreviewPage, string>> = {
	colors: `.w{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}.w i{font:10px/1.2 var(--fm);padding:18px 4px 4px;border-radius:4px;border:1px solid var(--bd);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.w i,.z i{font-style:normal}.w1{background:var(--pr);color:var(--pf)}.w2{background:var(--se);color:var(--sf)}.w3{background:var(--ac);color:var(--af)}.w4{background:var(--mu);color:var(--mf)}.w5{background:var(--bg)}.w6{background:var(--cd);color:var(--cf)}.w7{background:var(--de);color:#fff}.w8{background:var(--bd)}.z{display:flex;height:10px;border-radius:4px;overflow:hidden}.z i{flex:1}.z i:nth-child(1){background:var(--c1)}.z i:nth-child(2){background:var(--c2)}.z i:nth-child(3){background:var(--c3)}.z i:nth-child(4){background:var(--c4)}.z i:nth-child(5){background:var(--c5)}`,
	roundness: `.cr{flex:none;width:44px;height:44px;border:2px solid var(--fg);border-width:2px 0 0 2px;border-top-left-radius:calc(var(--r)*3)}`,
	surface: `.d{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:10px;border-radius:6px;background:var(--mu)}.d i{font:10px var(--fm);font-style:normal;padding:22px 4px 4px;color:var(--mf);background:var(--cd);border:var(--bw) solid var(--bd);border-radius:var(--r)}.d i:nth-child(1){box-shadow:var(--s1)}.d i:nth-child(2){box-shadow:var(--s2)}.d i:nth-child(3){box-shadow:var(--s3)}`,
	motion: `@keyframes bt{0%,49.9%{--at:1}50%,to{--at:0}}.mv{--at:1;animation:bt 3.2s infinite;position:relative;height:14px}.mv:before{content:"";position:absolute;left:0;right:0;top:7px;border-top:1px solid var(--bd)}.mv i{position:absolute;width:14px;height:14px;border-radius:50%;background:var(--pr);left:calc(var(--at)*100%);translate:calc(var(--at)*-100%) 0;transition:left var(--du) var(--ea),translate var(--du) var(--ea)}@media(prefers-reduced-motion:reduce){.mv{animation:none}}`
};
EXTRA.brand = EXTRA.colors;

const LEAD: Record<PreviewPage, string> = {
	brand: 'Everything decided so far, in light and dark.',
	values: 'Candidates for the brand’s values. Five or six will stay: tell Claude which, and what to reword.',
	fonts: 'Three options, each on top of everything decided so far, in light and dark. Tell Claude which one: A, B or C.',
	colors: 'Three options, each in light and dark. Tell Claude which one: A, B or C.',
	roundness: 'Three options, each on top of everything decided so far, in light and dark. Tell Claude which one: A, B or C.',
	surface: 'Three options, each on top of everything decided so far, in light and dark. Tell Claude which one: A, B or C.',
	motion: 'Three options, each moving on the same beat, in light and dark. Tell Claude which one: A, B or C.',
	voice: 'Three options, each writing the same three lines. Tell Claude which one: A, B or C.',
	imagery: 'Three options. Tell Claude which one: A, B or C.'
};

const DISTANCE = { close: 'close to the category', between: 'between close and apart', apart: 'apart from the category' };

/** A small piece of product interface in whatever look is in scope. */
const ui = (name: string, copy: Copy) =>
	`<div class="c"><p class="h">Welcome to ${esc(name)} <span class="q">New</span></p><p class="x">Leave your address and we will keep you posted.</p><span class="i">you@example.com</span><p class="y"><span class="b">${esc(copy.button)}</span><span class="u">Not now</span></p></div>`;

/** Where a face comes from, for faces that are not on Google Fonts (they are not loaded here). */
function faceLine(role: string, face: FontFace): string {
	const where =
		face.source === 'files'
			? ` (the brand’s own font files; not loaded here, so shown in ${esc(face.fallback.split(',')[0].trim())})`
			: face.source === 'system'
				? ' (installed only; shown in the fallback)'
				: '';
	return `${role} <b>${esc(face.family)}</b>${where}`;
}

const fontsFacts = (fonts: StepValue['fonts']) =>
	`<p class="x">${[faceLine('Heading', fonts.heading), faceLine('Body', fonts.body), faceLine('Mono', fonts.mono)].join(' · ')}</p>`;

function colorsFacts(palette: StepValue['colors']): string {
	const { recipe, light, dark, checks, adjusted } = palette;
	const passed = checks.filter((check) => check.pass).length;
	return [
		`<p class="x">Anchor <b>${esc(hex(recipe.anchor).toUpperCase())}</b> · ${esc(recipe.harmony)} · ${esc(recipe.neutral)} greys · ${DISTANCE[recipe.distance] ?? ''}</p>`,
		`<p class="x">Primary ${hex(light.primary).toUpperCase()} in light, ${hex(dark.primary).toUpperCase()} in dark.${checks.length ? ` ${passed} of ${checks.length} text pairs reach AA (4.5 to 1).` : ''}</p>`,
		...adjusted.map((line) => `<p class="x">Changed by the server: ${esc(line)}</p>`)
	].join('');
}

/** A radius in px for its four steps, the factors `src/app.css` derives them with. */
function radiusSteps(radius: string): string {
	const base = parseFloat(radius) * (radius.trim().endsWith('px') ? 1 : 16) || 0;
	return ([['sm', 0.6], ['md', 0.8], ['lg', 1], ['xl', 1.4]] as const).map(([name, f]) => `${name} ${Math.round(base * f)} px`).join(' · ');
}

const isFlat = (surface: StepValue['surface']) =>
	Object.values(surface.shadow).every((shadow) => shadow === 'none' || /^0 0 #0000$/.test(shadow.trim()));

function curve(motion: StepValue['motion']): string {
	const [x1, y1, x2, y2] = bezier(motion).map((n) => Math.round(n * 100));
	return `<svg viewBox="-4 -34 108 140" width="40" height="52" aria-hidden="true"><path d="M0,100H100M0,0H100" fill="none" stroke="currentColor" stroke-opacity=".25" stroke-width="2"/><path d="M0,100C${x1},${100 - y1} ${x2},${100 - y2} 100,0" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>`;
}

/** What an option is, said once: the facts that do not change between light and dark. */
function facts(step: OptionStep, value: StepValue[OptionStep]): string {
	const v = value as never;
	switch (step) {
		case 'fonts':
			return fontsFacts(v);
		case 'colors':
			return colorsFacts(v);
		case 'roundness': {
			const r = value as StepValue['roundness'];
			return `<p class="x"><b>${esc(r.radius)}</b> · ${radiusSteps(r.radius)}. ${esc(r.note)}</p>`;
		}
		case 'surface': {
			const s = value as StepValue['surface'];
			return `<p class="x"><b>${esc(s.borderWidth)}</b> lines, ${isFlat(s) ? 'no shadows' : 'shadows'}. ${esc(s.note)}</p>`;
		}
		case 'motion': {
			const m = value as StepValue['motion'];
			return `<div class="y">${curve(m)}<p class="x"><b>${esc(m.duration)}</b> · ${esc(m.easing)}<br>${esc(m.note)}</p></div>`;
		}
		default:
			return '';
	}
}

/** The colour roles of the look in scope, named, and the five chart colours as one strip. */
const SWATCHES = `<div class="w"><i class="w1">primary</i><i class="w2">secondary</i><i class="w3">accent</i><i class="w4">muted</i><i class="w5">page</i><i class="w6">card</i><i class="w7">error</i><i class="w8">border</i></div><div class="z"><i></i><i></i><i></i><i></i><i></i></div>`;

/** The part of an option drawn in its own look, once per mode. */
function panel(step: OptionStep, draft: Draft, copy: Copy): string {
	const card = ui(draft.name, copy);
	switch (step) {
		case 'fonts':
			return `<p class="h l">${esc(clip(copy.headline, 70))}</p><p>${esc(clip(copy.body, 150))}</p><p class="y"><span class="b">${esc(copy.button)}</span><span class="u">Learn more</span></p><p class="mo">0123456789 {a =&gt; b} != 1Il|O0</p>`;
		case 'colors':
			return SWATCHES + card;
		case 'roundness':
			return `<div class="y"><span class="cr"></span><span class="b">${esc(copy.button)}</span><span class="q">New</span></div>${card}`;
		case 'surface':
			return `<div class="d"><i>sm</i><i>md</i><i>lg</i></div>${card}`;
		case 'motion':
			return `<div class="mv"><i></i></div>${card}`;
		default:
			return '';
	}
}

/** What a text option says: voice and imagery. Drawn once, in the brand's look so far. */
function words(step: OptionStep, value: StepValue[OptionStep]): string {
	if (step === 'voice') {
		const { traits, samples } = value as StepValue['voice'];
		return `<div class="p"><p class="h l">${esc(samples.headline)}</p><p>${esc(samples.body)}</p><p><span class="b">${esc(samples.button)}</span></p></div><dl>${traits.map(({ trait, description }) => `<dt>${esc(trait)}</dt><dd>${esc(description)}</dd>`).join('')}</dl>`;
	}
	const { summary, attributes } = value as StepValue['imagery'];
	return `<p class="h">${esc(summary)}</p><p class="y">${attributes.map((attribute) => `<span class="q">${esc(attribute)}</span>`).join('')}</p>`;
}

const VISUAL = new Set<OptionStep>(['fonts', 'colors', 'roundness', 'surface', 'motion']);

/** The variable rules for one look in both modes, under a class of its own. */
function themes(name: string, look: Look, step: PreviewPage): string {
	const options = { palette: step === 'colors' || step === 'brand', motion: step === 'motion', depth: step === 'surface' };
	return `.${name}l{${varsOf(look, 'light', options)}}.${name}d{${varsOf(look, 'dark', options)}}`;
}

/** Light and dark of one look, side by side where there is room. */
const modes = (name: string, inner: string) =>
	`<div class="m">${(['light', 'dark'] as Mode[]).map((mode) => `<div class="p ${name}${mode[0]}"><p class="t">${mode}</p>${inner}</div>`).join('')}</div>`;

function document(title: string, looks: Look[], css: string, body: string, base: Look): string {
	const chrome = `:root{${varsOf(base, 'light')}}@media(prefers-color-scheme:dark){:root{${varsOf(base, 'dark')}}}`;
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>${fontsLink([base, ...looks])}<style>${CSS}${chrome}${css}</style></head><body><main>${body}</main></body></html>`;
}

const header = (draft: Draft, eyebrow: string, heading: string, lead: string) =>
	`<p class="k">${esc(draft.name)} · ${eyebrow}</p><h1>${esc(heading)}</h1><p class="s">${lead}</p>`;

function optionsPage(draft: Draft, step: OptionStep): string {
	const options = (draft.options[step] ?? []) as Option[];
	const base = lookOf(draft);
	const copy = copyOf(draft);
	const visual = VISUAL.has(step);
	const looks = options.map((option) => lookOf(draft, step, option));
	let css = EXTRA[step] ?? '';
	const sections = options.map((option, i) => {
		const name = option.label.toLowerCase();
		if (visual) css += themes(name, looks[i], step);
		const origin = option.origin?.from === 'captured' ? `<p class="t">Read from the brand’s material</p>` : '';
		const body = visual ? facts(step, option.value) + modes(name, panel(step, draft, copy)) : words(step, option.value);
		return `<section class="o"><h2><span class="n">${option.label}</span>${esc(option.title)}</h2>${origin}<p class="s">${esc(option.reason)}</p>${body}</section>`;
	});
	const name = STEP_NAMES[step];
	const decision = describe(draft, step);
	const now = decision ? ` Decided so far: ${esc(decision)}.` : '';
	return document(
		`${name} · ${draft.name}`,
		visual ? looks : [],
		css,
		`${header(draft, `Step ${STEPS.indexOf(step) + 1} of ${STEPS.length}`, name, LEAD[step] + now)}<div class="g">${sections.join('')}</div>`,
		base
	);
}

function valuesPage(draft: Draft): string {
	const items = draft.candidates.map(
		({ value, meaning, keywords }) => `<li><b>${esc(value)}</b> ${esc(meaning)} <span class="x">${keywords.map(esc).join(' · ')}</span></li>`
	);
	return document(
		`Values · ${draft.name}`,
		[],
		'',
		`${header(draft, `Step 1 of ${STEPS.length}`, 'Values', LEAD.values)}<ol>${items.join('')}</ol>`,
		lookOf(draft)
	);
}

/** An SVG as an image address: only the characters that would break it are encoded. */
const svgSrc = (svg: string) =>
	`data:image/svg+xml,${svg.replace(/\s+/g, ' ').replace(/"/g, "'").replace(/[%#<>&]/g, (c) => encodeURIComponent(c))}`;

/** Above this an inlined logo would be most of the document; it is named instead. */
const LOGO_MAX = 6000;

async function brandPage(draft: Draft): Promise<string> {
	const look = lookOf(draft);
	const copy = copyOf(draft);
	const c = draft.chosen;
	const parts: string[] = [];
	if (c.logo !== undefined) {
		const logo = await finished(c.logo).catch(() => undefined);
		const src = logo && svgSrc(logo.svg);
		parts.push(
			src && src.length <= LOGO_MAX
				? `<h3>Logo</h3><p class="y"><img src="${src}" alt="${esc(draft.name)} logo" width="96" height="96" style="object-fit:contain"></p>`
				: `<h3>Logo</h3><p class="x">Logo ${c.logo}${logo ? `: ${esc(logo.logo.subject)}` : ''}. Too detailed to include here; it is on the brand page.</p>`
		);
	}
	if (c.values) parts.push(`<h3>Values</h3><ul>${c.values.map(({ value, meaning }) => `<li><b>${esc(value)}</b> ${esc(meaning)}</li>`).join('')}</ul>`);
	const lines = (['fonts', 'colors', 'roundness', 'surface', 'motion'] as const)
		.map((step) => [STEP_NAMES[step], describe(draft, step)] as const)
		.filter(([, line]) => line)
		.map(([name, line]) => `<dt>${name}</dt><dd>${esc(line!)}</dd>`);
	if (lines.length) parts.push(`<h3>Look</h3><dl>${lines.join('')}</dl>`);
	parts.push(modes('a', `${SWATCHES}<p class="h l">${esc(clip(copy.headline, 70))}</p>${ui(draft.name, copy)}`));
	if (c.voice) parts.push(`<h3>Voice</h3>${words('voice', c.voice)}`);
	if (c.imagery) parts.push(`<h3>Imagery</h3>${words('imagery', c.imagery)}`);
	const done = decided(draft);
	return document(
		draft.name,
		[],
		(EXTRA.brand ?? '') + themes('a', look, 'brand'),
		`${header(draft, `${done} of 9 decided`, draft.name, esc(clip(draft.strategy.purpose || draft.idea, 200)))}${parts.join('')}`,
		look
	);
}

/** Why a page has no compact preview, or undefined if it has one. */
export function missing(draft: Draft, page: PreviewPage): string | undefined {
	if (page === 'brand') return undefined;
	const open = page === 'values' ? draft.candidates.length : draft.options[page]?.length;
	return open ? undefined : `Nothing is on the table for ${page}, so there is no options page to show.`;
}

/** The compact preview of one page, as a whole HTML document. Throws if there is nothing to show. */
export async function compactPreview(draft: Draft, page: PreviewPage): Promise<string> {
	const why = missing(draft, page);
	if (why) throw new Error(why);
	if (page === 'brand') return brandPage(draft);
	if (page === 'values') return valuesPage(draft);
	return optionsPage(draft, page);
}
