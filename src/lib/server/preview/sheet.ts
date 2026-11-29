import { Resvg } from '@resvg/resvg-js';
import type { Draft, Option, OptionStep, Tokens } from '#lib/brand.ts';
import { lookOf, themeVars, type Look } from '#lib/theme.ts';
import type { Image } from '../tool.ts';
import { esc, hex, rgba, type Mode } from './html.ts';

/**
 * A small picture of a step's three options side by side, for the propose replies: the calling
 * model sees what the person will see before it talks about it, and a client without any page
 * still has something to show. Drawn as SVG and rendered with resvg, so only what SVG can draw
 * without a browser: colour, corner radius, line weight and shadow. Fonts and motion need a
 * browser and get no sheet.
 */

const STEPS_WITH_SHEET = new Set<OptionStep>(['colors', 'roundness', 'surface']);

const COLUMN = 200;
const PAD = 12;
const TOP = 34;
const ROW = 112;
const WIDTH = COLUMN * 3;
const HEIGHT = TOP + ROW * 2 + PAD;

/** Text the picture carries; resvg takes the first of these it finds on the machine. */
const FONT = `font-family="DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif"`;

const px = (value: string) => {
	const n = parseFloat(value);
	if (!Number.isFinite(n)) return 0;
	return value.trim().endsWith('rem') ? n * 16 : n;
};

type Shadow = { x: number; y: number; blur: number; color: string; alpha: number };

/**
 * The first shadow of a CSS `box-shadow`, with `var(--foreground)` and `color-mix(... N%,
 * transparent)` worked out against the mode's text colour. Undefined if there is none.
 */
function shadowOf(css: string, tokens: Tokens): Shadow | undefined {
	const first = css.split(/,(?![^(]*\))/)[0]?.trim() ?? '';
	if (!first || first === 'none') return undefined;
	const lengths = first.match(/-?\d*\.?\d+(px|rem)?(?=\s|$)/g)?.map(px) ?? [];
	const [x = 0, y = 0, blur = 0] = lengths;
	const foreground = hex(tokens.foreground);
	let color = foreground;
	let alpha = 1;
	const mixed = first.match(/color-mix\([^)]*?(\d+(?:\.\d+)?)%[^)]*\)/);
	if (mixed) alpha = Number(mixed[1]) / 100;
	else if (!/var\(--foreground\)/.test(first)) {
		const plain = rgba(first.replace(/^(\s*-?\d*\.?\d+(px|rem)?\s+)+/, ''));
		if (!plain) return undefined;
		color = plain.hex;
		alpha = plain.alpha;
	}
	if (alpha === 0 || (x === 0 && y === 0 && blur === 0)) return undefined;
	return { x, y, blur, color, alpha };
}

/** A card (rectangle) with the look's border and shadow, drawn at a place. */
function card(look: Look, tokens: Tokens, at: { x: number; y: number; w: number; h: number }, id: string): string {
	const radius = Math.min(px(look.roundness.radius), at.h / 2);
	const stroke = px(look.surface.borderWidth) || 1;
	const border = hex(look.surface.outline ? tokens.foreground : tokens.border);
	const shadow = shadowOf(look.surface.shadow.md, tokens);
	let under = '';
	let filter = '';
	if (shadow && shadow.blur > 0) {
		under = `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="${shadow.x}" dy="${shadow.y}" stdDeviation="${shadow.blur / 2}" flood-color="${shadow.color}" flood-opacity="${shadow.alpha}"/></filter>`;
		filter = ` filter="url(#${id})"`;
	} else if (shadow) {
		under = `<rect x="${at.x + shadow.x}" y="${at.y + shadow.y}" width="${at.w}" height="${at.h}" rx="${radius}" fill="${shadow.color}" fill-opacity="${shadow.alpha}"/>`;
	}
	return `${under}<rect x="${at.x}" y="${at.y}" width="${at.w}" height="${at.h}" rx="${radius}" fill="${hex(tokens.card)}" stroke="${border}" stroke-width="${stroke}"${filter}/>`;
}

/** One option in one mode: page, a card with a heading bar and a line, a button, and for colours the roles. */
function tile(step: OptionStep, look: Look, mode: Mode, x: number, y: number, id: string): string {
	const tokens = Object.fromEntries(
		Object.entries(themeVars(look, mode))
			.filter(([name]) => !name.startsWith('--shadow') && !name.startsWith('--font'))
			.map(([name, value]) => [name.slice(2), value])
	) as unknown as Tokens;
	const w = COLUMN - PAD * 2;
	const h = ROW - PAD;
	const radius = Math.min(px(look.roundness.radius), 14);
	const out = [`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${hex(tokens.background)}" stroke="${hex(tokens.border)}"/>`];
	out.push(`<text x="${x + 8}" y="${y + 14}" font-size="9" fill="${hex(tokens['muted-foreground'])}" ${FONT}>${mode}</text>`);
	out.push(card(look, tokens, { x: x + 8, y: y + 22, w: w - 16, h: 50 }, id));
	out.push(`<rect x="${x + 18}" y="${y + 32}" width="${w * 0.5}" height="7" rx="2" fill="${hex(tokens['card-foreground'])}"/>`);
	out.push(`<rect x="${x + 18}" y="${y + 46}" width="${w * 0.66}" height="5" rx="2" fill="${hex(tokens['muted-foreground'])}"/>`);
	out.push(`<rect x="${x + 18}" y="${y + 57}" width="${w * 0.36}" height="9" rx="${Math.min(radius * 0.8, 4.5)}" fill="${hex(tokens.primary)}"/>`);
	if (step === 'colors') {
		const roles = ['primary', 'secondary', 'accent', 'muted', 'chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'] as const;
		const size = (w - 16) / roles.length;
		roles.forEach((role, i) =>
			out.push(`<rect x="${x + 8 + i * size}" y="${y + 78}" width="${size - 2}" height="${h - 86}" rx="2" fill="${hex(tokens[role])}"/>`)
		);
	} else {
		out.push(`<rect x="${x + 8}" y="${y + 80}" width="${w * 0.4}" height="${h - 88}" rx="${radius * 0.8}" fill="${hex(tokens.primary)}"/>`);
		out.push(
			`<rect x="${x + 16 + w * 0.4}" y="${y + 80}" width="${w * 0.4}" height="${h - 88}" rx="${radius * 0.8}" fill="${hex(tokens.background)}" stroke="${hex(look.surface.outline ? tokens.foreground : tokens.input)}" stroke-width="${px(look.surface.borderWidth) || 1}"/>`
		);
	}
	return out.join('');
}

/** The sheet as SVG: three columns A, B, C, light above dark. */
export function sheetSvg(draft: Draft, step: OptionStep, options: Option[]): string {
	const parts = options.map((option, i) => {
		const look = lookOf(draft, step, option);
		const x = i * COLUMN + PAD;
		const title = `${option.label}  ${option.title.length > 22 ? `${option.title.slice(0, 21)}…` : option.title}`;
		return [
			`<text x="${x}" y="22" font-size="13" font-weight="bold" fill="#171717" ${FONT}>${esc(title)}</text>`,
			tile(step, look, 'light', x, TOP, `s${i}l`),
			tile(step, look, 'dark', x, TOP + ROW, `s${i}d`)
		].join('');
	});
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}"><rect width="100%" height="100%" fill="#fff"/>${parts.join('')}</svg>`;
}

/**
 * The contact sheet of a step's open options as a PNG, or nothing: for a step without a sheet,
 * with fewer than one option, or if it cannot be drawn (the reply goes out without it).
 */
export function contactSheet(draft: Draft, step: OptionStep): Image[] {
	const options = (draft.options[step] ?? []) as Option[];
	if (!STEPS_WITH_SHEET.has(step) || !options.length) return [];
	try {
		const png = new Resvg(sheetSvg(draft, step, options), { fitTo: { mode: 'width', value: WIDTH * 2 } }).render().asPng();
		return [{ data: Buffer.from(png).toString('base64'), mimeType: 'image/png' }];
	} catch (e) {
		console.warn(`[preview] no contact sheet for ${step}:`, e);
		return [];
	}
}
