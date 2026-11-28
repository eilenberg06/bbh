// Helpers for the capture board (/capture): colour maths, text picks, formatting, and `sx`, which
// writes a style object as an inline style string (the React version passed objects).
import type { Brand, Entry, TextStyleValue } from '#lib/brand-json.ts';

const UNITLESS = new Set(['fontWeight', 'lineHeight', 'opacity', 'zIndex', 'flex', 'flexGrow', 'flexShrink', 'order']);

/** `{ fontSize: 14, lineHeight: 1.2 }` → `font-size:14px;line-height:1.2`. Undefined values are left out. */
export function sx(style: Record<string, string | number | undefined | null>): string {
	return Object.entries(style)
		.filter(([, v]) => v !== undefined && v !== null && v !== '')
		.map(([k, v]) => {
			const prop = k.startsWith('--') ? k : k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
			return `${prop}:${typeof v === 'number' && !UNITLESS.has(k) ? `${v}px` : v}`;
		})
		.join(';');
}

export type Palette = { canvas: string; ink: string; primary: string | null; onPrimary: string };

export function palette(b: Brand): Palette {
	const bg = b.colors.find((x) => x.role === 'background')?.value.hex || '#FFFFFF';
	const tx = b.colors.find((x) => x.role === 'text')?.value.hex || '#111111';
	const pr = b.colors.find((x) => x.role === 'primary')?.value.hex || null;
	return { canvas: bg, ink: tx, primary: pr, onPrimary: pr ? onColor(pr) : '#fff' };
}

export const fam = (cssFamily: string | undefined, family: string, fallback = 'system-ui, sans-serif') =>
	cssFamily ? `"${cssFamily}", "${family}", ${fallback}` : `"${family}", ${fallback}`;

/** The text style as CSS properties, its size capped at `maxPx`. */
export function styleCss(s: TextStyleValue, maxPx?: number) {
	const size = maxPx ? Math.min(s.size, maxPx) : s.size;
	const lh = s.lineHeight ? s.lineHeight / s.size : s.size > 28 ? 1.08 : 1.4;
	return { fontFamily: fam(s.cssFamily, s.family), fontSize: size, fontWeight: s.weight, lineHeight: lh, letterSpacing: `${s.letterSpacing}em`, textTransform: s.transform };
}

export function pickHeadline(b: Brand, h1?: Entry<TextStyleValue>) {
	const home = b.meta.pages[0]?.url;
	const fromHome = b.copy.headlines.find((h) => norm(h.evidence[0]?.page || '') === norm(home || '') && h.value.length >= 12 && h.value.length <= 70);
	if (fromHome) return fromHome.value;
	if (h1 && h1.value.sample.length >= 8 && h1.value.sample.length <= 80) return h1.value.sample;
	return b.copy.headlines[0]?.value || b.meta.name;
}

export function homeBody(b: Brand): string[] {
	const home = norm(b.meta.pages[0]?.url || '');
	return b.copy.body.filter((x) => norm(x.evidence[0]?.page || '') === home && x.value.length >= 50 && x.value.length <= 240).map((x) => x.value);
}

export function bezier(v: string): [number, number, number, number] | null {
	const named: Record<string, [number, number, number, number]> = { ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1] };
	if (named[v]) return named[v];
	const m = v.match(/cubic-bezier\(([^)]+)\)/);
	if (!m) return null;
	const p = m[1].split(',').map(Number);
	return p.length === 4 && p.every((n) => !Number.isNaN(n)) ? (p as [number, number, number, number]) : null;
}

export const shortUsage = (u: string) => (/headline/i.test(u) && /body|text|ui/i.test(u) ? 'everything' : u);
export const shortName = (n?: string) => (n ? n.replace('entrance animations', 'entrances').replace('background color', 'bg').replace(/^color$/, 'colour') : '');
export const svgData = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
export const host = (u: string) => {
	try {
		return new URL(u).host.replace(/^www\./, '');
	} catch {
		return u;
	}
};
export const pathOf = (u: string) => {
	try {
		const x = new URL(u);
		return x.host.replace(/^www\./, '') + (x.pathname === '/' ? '' : x.pathname);
	} catch {
		return u;
	}
};
export const norm = (u: string) => u.replace(/#.*$/, '').replace(/\/$/, '').replace(/^https?:\/\/(www\.)?/, '');
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
export const pctx = (n: number) => (n >= 0.1 ? `${Math.round(n * 100)}%` : n >= 0.01 ? `${(n * 100).toFixed(1)}%` : n > 0 ? '<1%' : '—');

function hexRgb(h: string) {
	const m = h.replace('#', '');
	return [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16) / 255);
}
function lum(h: string) {
	const [r, g, b] = hexRgb(h).map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function isDarkHex(h: string) {
	return /^#[0-9a-f]{6}$/i.test(h) && lum(h) < 0.25;
}
export function onColor(h: string) {
	return lum(h) < 0.4 ? '#FFFFFF' : '#111111';
}
