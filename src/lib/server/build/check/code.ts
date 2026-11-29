import { TOKENS, type Token } from '#lib/brand.ts';
import {
	CLOSE,
	FAR,
	SAME,
	TAILWIND_COLOURS,
	TAILWIND_RADII,
	alphaOf,
	contrast,
	gap,
	hexOf,
	isBlack,
	isGrey,
	isToken,
	isWhite,
	millis,
	nearestRole,
	neutralRoles,
	over,
	pixels,
	stepsOf,
	svgColours,
	type Mode,
	type Reference
} from './brand.ts';

/**
 * Reads code a coding agent wrote (CSS, HTML, JSX, TSX, Svelte, Vue) the way it is really written,
 * without a parser: Tailwind classes (in `class`, `className`, `cn(...)`, `cva(...)`, `@apply`),
 * inline styles in HTML and JSX, CSS in `<style>` blocks, CSS files and styled template literals,
 * and colour values anywhere a string holds one. Each thing that is off brand becomes an `Issue`
 * that says exactly what to write instead.
 *
 * False alarms make an agent stop trusting the check, so everything that IS the brand passes
 * quietly: the token utilities (`bg-primary`, `rounded-md`, `shadow-sm`, `duration-150` when that
 * is the brand's), `var(--...)`, `currentColor`, `transparent`, `inherit`, white and black where
 * they are a token's value or a see-through overlay, CSS that only defines the tokens as the brand
 * has them, and the colours inside an inline copy of the logo.
 */

export type Severity = 'must' | 'should' | 'could';
export type Topic = 'contrast' | 'colour' | 'type' | 'radius' | 'shadow' | 'motion' | 'token';

export type Issue = { severity: Severity; topic: Topic; line: number; text: string };

export type Checked = { issues: Issue[]; counted: { colours: number; classes: number; declarations: number } };

// ---------------------------------------------------------------- reading the text

/** Comments blanked out (offsets and line breaks kept), so a colour in a comment is not reported. */
function withoutComments(code: string): string {
	const blank = (match: string) => match.replace(/[^\n]/g, ' ');
	return code
		.replace(/\/\*[\s\S]*?\*\//g, blank)
		.replace(/<!--[\s\S]*?-->/g, blank)
		.replace(/(^|[\s;{}(),])\/\/[^\n]*/g, (match, lead: string) => lead + blank(match.slice(lead.length)));
}

/** The line of an offset, counted from 1. */
function liner(code: string): (at: number) => number {
	const breaks: number[] = [];
	for (let i = 0; i < code.length; i++) if (code[i] === '\n') breaks.push(i);
	return (at) => {
		let low = 0;
		let high = breaks.length;
		while (low < high) {
			const mid = (low + high) >> 1;
			if (breaks[mid] < at) low = mid + 1;
			else high = mid;
		}
		return low + 1;
	};
}

/** The offset just after the bracket that closes the one at `open`, or the end of the text. */
function closing(code: string, open: number): number {
	const pairs: Record<string, string> = { '{': '}', '(': ')', '[': ']' };
	const stack: string[] = [];
	let quote = '';
	for (let i = open; i < code.length; i++) {
		const c = code[i];
		if (quote) {
			if (c === '\\') i++;
			else if (c === quote) quote = '';
			continue;
		}
		if (c === '"' || c === "'" || c === '`') quote = c;
		else if (pairs[c]) stack.push(pairs[c]);
		else if (c === stack.at(-1)) {
			stack.pop();
			if (!stack.length) return i + 1;
		}
	}
	return code.length;
}

/** The string literals in a stretch of code, with where each one's text starts. */
function literals(code: string, from: number, to: number): { text: string; at: number }[] {
	const found: { text: string; at: number }[] = [];
	const part = code.slice(from, to);
	for (const match of part.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)) {
		const text = match[1] ?? match[2] ?? match[3] ?? '';
		// In a template literal, the `${...}` parts are code, not classes.
		found.push({ text: text.replace(/\$\{[^}]*\}/g, (hole) => ' '.repeat(hole.length)), at: from + (match.index ?? 0) + 1 });
	}
	return found;
}

const kebab = (name: string) => (name.startsWith('--') ? name : name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).toLowerCase());

/** Where CSS is: the whole text for a stylesheet, else `<style>` blocks and styled template literals. */
function cssRegions(code: string, file: string): [number, number][] {
	const sheet =
		/\.(css|scss|sass|less|pcss|postcss|styl)$/i.test(file) ||
		(!file && !/<\/?[A-Za-z][\w-]*[\s>/]|=>|\bfunction\b|\bexport\b|(?<!@)\bimport\b|\bclass(Name)?\s*=/.test(code) && /[{;]\s*-{0,2}[a-z][\w-]*\s*:[^;{}]+[;}]/i.test(code));
	if (sheet) return [[0, code.length]];
	const regions: [number, number][] = [];
	for (const match of code.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
		const start = (match.index ?? 0) + match[0].indexOf('>') + 1;
		regions.push([start, start + match[1].length]);
	}
	for (const match of code.matchAll(/\b(?:css|styled(?:\.\w+|\([^)]*\))(?:\.attrs\([^)]*\))?|createGlobalStyle|keyframes|injectGlobal|global)\s*`([^`]*)`/g)) {
		const start = (match.index ?? 0) + match[0].indexOf('`') + 1;
		regions.push([start, start + match[1].length]);
	}
	return regions;
}

type Declaration = { prop: string; value: string; at: number; block: string; jsx: boolean };

/** Every `property: value` in the CSS, the inline styles and the JSX style objects, grouped by the element or rule they style. */
function declarations(code: string, file: string): Declaration[] {
	const found: Declaration[] = [];
	for (const [from, to] of cssRegions(code, file)) {
		const part = code.slice(from, to);
		for (const match of part.matchAll(/(?:^|[{;\s])(--[\w-]+|-?[A-Za-z][\w-]*)\s*:\s*([^;{}]+?)\s*(?=;|\}|$)/g)) {
			const at = from + (match.index ?? 0) + match[0].indexOf(match[2], match[0].indexOf(':'));
			found.push({ prop: match[1].toLowerCase(), value: match[2], at, block: `css${part.lastIndexOf('{', at - from)}@${from}`, jsx: false });
		}
	}
	// style="color: #333; border-radius: 12px" in HTML, Svelte and Vue
	for (const match of code.matchAll(/(?<![\w:-])style\s*=\s*(["'])([\s\S]*?)\1/g)) {
		const start = (match.index ?? 0) + match[0].indexOf(match[1]) + 1;
		for (const piece of match[2].matchAll(/(--[\w-]+|-?[A-Za-z][\w-]*)\s*:\s*([^;]+)/g))
			found.push({ prop: piece[1].toLowerCase(), value: piece[2].trim(), at: start + (piece.index ?? 0) + piece[0].indexOf(piece[2]), block: `style${start}`, jsx: false });
	}
	// style:color="#333" in Svelte
	for (const match of code.matchAll(/\bstyle:(--[\w-]+|[a-z][\w-]*)\s*=\s*["'{]([^"'}]*)/g))
		found.push({ prop: match[1], value: match[2].trim(), at: (match.index ?? 0) + match[0].length - match[2].length, block: `directive${match.index}`, jsx: false });
	// style={{ color: '#333', borderRadius: 12 }} in JSX
	for (const match of code.matchAll(/\bstyle\s*=\s*\{\s*\{/g)) {
		const open = (match.index ?? 0) + match[0].lastIndexOf('{');
		const end = closing(code, open);
		const body = code.slice(open + 1, end - 1);
		for (const piece of body.matchAll(/([A-Za-z_$][\w$]*|"[^"]+"|'[^']+')\s*:\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`|-?\d*\.?\d+(?![\w.])|[^,}\n]+)/g)) {
			const key = kebab(piece[1].replace(/^["']|["']$/g, ''));
			let value = piece[2].trim();
			const quoted = /^["'`]/.test(value);
			if (quoted) value = value.slice(1, -1);
			// React writes a bare number as pixels for lengths.
			else if (/^-?\d*\.?\d+$/.test(value) && /radius|width|size|spacing/.test(key)) value = `${value}px`;
			found.push({ prop: key, value, at: open + 1 + (piece.index ?? 0) + piece[0].lastIndexOf(piece[2]) + (quoted ? 1 : 0), block: `jsx${open}`, jsx: true });
		}
	}
	return found;
}

type ClassString = { text: string; at: number; group: string };

/** The class strings: `class`, `className`, `:class`, `class:list`, `cn(...)`, `clsx(...)`, `cva(...)`, `tv(...)`, `@apply`. */
function classStrings(code: string): ClassString[] {
	const found = new Map<number, ClassString>();
	const add = (text: string, at: number, group: string) => {
		if (!found.has(at)) found.set(at, { text, at, group });
	};
	for (const match of code.matchAll(/(?<![\w-])(?:class|className|class:list|:class|tw)\s*=\s*(["'])([\s\S]*?)\1/g))
		add(match[2], (match.index ?? 0) + match[0].indexOf(match[1]) + 1, `attr${match.index}`);
	for (const match of code.matchAll(/(?<![\w-])(?:class|className|class:list|:class)\s*=\s*\{/g)) {
		const open = (match.index ?? 0) + match[0].length - 1;
		for (const literal of literals(code, open, closing(code, open))) add(literal.text, literal.at, `attr${match.index}`);
	}
	for (const match of code.matchAll(/\b(cn|clsx|cx|classnames|classNames|twMerge|twJoin|cva|tv)\s*\(/g)) {
		const open = (match.index ?? 0) + match[0].length - 1;
		// The variants of cva and tv are separate elements; cn and clsx join into one.
		const joined = !/^(cva|tv)$/.test(match[1]);
		for (const literal of literals(code, open, closing(code, open))) add(literal.text, literal.at, joined ? `call${match.index}` : `literal${literal.at}`);
	}
	for (const match of code.matchAll(/@apply\s+([^;}\n]+)/g)) add(match[1], (match.index ?? 0) + match[0].indexOf(match[1]), `apply${match.index}`);
	// class:bg-red-500={x} in Svelte
	for (const match of code.matchAll(/\bclass:([^\s=>]+)\s*=/g)) add(match[1], (match.index ?? 0) + 6, `directive${match.index}`);
	return [...found.values()];
}

/** Inline SVGs that are the brand's logo: labelled as a logo or the brand's name, or painted only in the logo's colours. */
function logoRegions(code: string, reference: Reference): [number, number][] {
	const regions: [number, number][] = [];
	const name = reference.name.trim().toLowerCase();
	for (const match of code.matchAll(/<svg\b[\s\S]*?<\/svg>/gi)) {
		const svg = match[0];
		const head = svg.slice(0, svg.indexOf('>') + 1) + (svg.match(/<title[^>]*>[\s\S]*?<\/title>/i)?.[0] ?? '');
		const labelled = /logo/i.test(head) || (name.length > 1 && head.toLowerCase().includes(name));
		const colours = svgColours(svg);
		const painted = reference.logoColours.length > 0 && colours.length > 0 && colours.every((colour) => reference.logoColours.some((logo) => gap(colour, logo) < SAME));
		if (labelled || painted) regions.push([match.index ?? 0, (match.index ?? 0) + svg.length]);
	}
	return regions;
}

const inside = (regions: [number, number][], at: number) => regions.some(([from, to]) => at >= from && at < to);

// ---------------------------------------------------------------- what a colour should be

type Paints = 'text' | 'bg' | 'border' | 'any';

const role = (token: Token) => (token === 'primary' ? 'the brand colour (primary)' : `the role ${token}`);

/**
 * How a written colour relates to the brand, in words, and the role it should be. A grey that is
 * near no role is still most likely text or a surface, so it is offered the two nearest neutral
 * roles; a colour that stands out and is near no role is an accent the brand already has: its
 * brand colour. `note` goes right after the written value ("(Tailwind's palette)").
 */
function describe(reference: Reference, written: string, hex: string, paints: Paints, note = ''): { what: string; token: Token; fits: boolean; or?: Token } {
	const near = nearestRole(reference, hex, paints);
	const at = `\`${near.hex}\``;
	const subject = `\`${written}\`${note}`;
	if (near.distance < SAME) return { what: `${subject} is ${role(near.token)}`, token: near.token, fits: true };
	if (near.distance < CLOSE) return { what: `${subject} is close to ${role(near.token)} ${at}`, token: near.token, fits: true };
	if (isGrey(hex)) {
		const [first, second] = neutralRoles(reference, hex, paints);
		return { what: `${subject} is a grey of its own, not one of the brand's`, token: first, fits: true, or: second };
	}
	if (near.distance < FAR) return { what: `${subject} is not a brand colour; the nearest role is ${near.token} ${at}`, token: near.token, fits: true };
	if (paints === 'any') return { what: `${subject} is not a brand colour and no role is near it (nearest ${near.token} ${at})`, token: near.token, fits: false };
	return {
		what: `${subject} is not a brand colour and no role is near it; a colour that stands out is the brand colour here (primary \`${reference.tokens.light.primary}\`)`,
		token: 'primary',
		fits: true
	};
}

const PICK = 'pick the role by its purpose (text-foreground, text-muted-foreground, bg-card, bg-muted, border-border, bg-primary)';

/** "`bg-foreground`" or "`bg-foreground` (or `bg-muted-foreground`)", from a pattern with ROLE in it. */
const either = (pattern: string, described: { token: Token; or?: Token }) =>
	`\`${pattern.replaceAll('ROLE', described.token)}\`${described.or ? ` (or \`${pattern.replaceAll('ROLE', described.or)}\`)` : ''}`;

/** Utility prefix → what it paints. */
function paintsOf(utility: string): Paints {
	if (/^(text|placeholder|caret|decoration)$/.test(utility)) return 'text';
	if (/^(bg|from|via|to|fill|accent)$/.test(utility)) return 'bg';
	if (/^(border|ring|outline|divide|stroke)/.test(utility)) return 'border';
	return 'any';
}

/** CSS property → what it paints. */
function paintsOfProp(prop: string): Paints {
	if (/^(color|caret-color|text-decoration-color|-webkit-text-fill-color|text-color|foreground)$/.test(prop)) return 'text';
	if (/^(background|background-color|bg|fill|backdrop|stop-color)/.test(prop)) return 'bg';
	if (/^(border|outline|stroke|ring|column-rule)/.test(prop)) return 'border';
	return 'any';
}

// ---------------------------------------------------------------- the scale

/** The brand's radius steps around a pixel value, as words. */
function radiusAdvice(reference: Reference, px: number, css: boolean): { exact?: string; around: string } {
	const steps = stepsOf(reference);
	const expr: Record<string, string> = { sm: 'calc(var(--radius) * 0.6)', md: 'calc(var(--radius) * 0.8)', lg: 'var(--radius)', xl: 'calc(var(--radius) * 1.4)', '2xl': 'calc(var(--radius) * 1.8)' };
	const show = ([name, value]: [string, number]) => `\`rounded-${name}\` is ${value} px${css ? ` (\`${expr[name]}\`)` : ''}`;
	const exact = steps.find(([, value]) => Math.abs(value - px) <= 0.5);
	if (exact) return { exact: css ? `\`rounded-${exact[0]}\` / \`${expr[exact[0]]}\`` : `\`rounded-${exact[0]}\``, around: '' };
	const below = [...steps].reverse().find(([, value]) => value < px);
	const above = steps.find(([, value]) => value > px);
	if (!below) return { around: `${show(steps[0])}; \`rounded-none\` is square` };
	if (!above) return { around: `${show(steps.at(-1)!)}, \`rounded-full\` a pill` };
	return { around: `${show(below)}, ${show(above).replace(/^`rounded-/, '`rounded-')}` };
}

const isFull = (value: string) => /^(\d*\.?\d+%|9{3,}\d*px|\d{4,}px)$/.test(value.trim()) && (value.trim().endsWith('px') || parseFloat(value) >= 50);

const sameEasing = (a: string, b: string) => a.replace(/[\s_]/g, '').toLowerCase() === b.replace(/[\s_]/g, '').toLowerCase();

/** The brand's duration, or the one its entrances have: both are the brand's motion. */
const brandSpeed = (reference: Reference, ms: number) =>
	Math.abs(ms - reference.duration) < 1 || (reference.entrance !== undefined && reference.entrance.duration > 0 && Math.abs(ms - reference.entrance.duration) < 1);

/** The brand's curve, or the one its entrances have. */
const brandCurve = (reference: Reference, curve: string) =>
	sameEasing(curve, reference.easing) || (reference.entrance !== undefined && sameEasing(curve, reference.entrance.easing));

const shadowAdvice = (reference: Reference) =>
	reference.flat
		? 'this brand is flat (no shadows): drop it and separate with `border` and `bg-card`'
		: `use \`shadow-sm\`, \`shadow-md\` or \`shadow-lg\` (\`var(--shadow-md)\` in CSS), which carry the brand's depth`;

const FACE_ADVICE = (reference: Reference) =>
	`\`font-heading\` (${reference.fonts.heading}) for headings, \`font-sans\` (${reference.fonts.body}) for text, \`font-mono\` (${reference.fonts.mono}) for code`;

/** The brand face a family names, with its utility, or undefined. */
function brandFace(reference: Reference, family: string): string | undefined {
	const name = family.trim().replace(/^["']|["']$/g, '').toLowerCase();
	if (name === reference.fonts.heading.toLowerCase()) return 'font-heading';
	if (name === reference.fonts.body.toLowerCase()) return 'font-sans';
	if (name === reference.fonts.mono.toLowerCase()) return 'font-mono';
	return undefined;
}

// ---------------------------------------------------------------- Tailwind classes

/** A colour a class gives an element: a role (follows light and dark) or a fixed value. */
type Paint = { label: string; light: string; dark: string; alpha: number; token?: Token };

const COLOUR_UTILITY = /^(bg|text|border(?:-[xytrblse])?|ring(?:-offset)?|outline|fill|stroke|from|via|to|decoration|divide|placeholder|caret|accent|shadow|inset-shadow|inset-ring)-(.+)$/;
const PASSING = new Set(['transparent', 'current', 'inherit', 'initial', 'unset', 'none', 'auto']);
const WEIGHTS = new Set(['thin', 'extralight', 'light', 'normal', 'medium', 'semibold', 'bold', 'extrabold', 'black']);
const SIZES = ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl', '8xl', '9xl'];

/** One class split into its variants (`dark`, `hover`, `md`) and the utility itself. */
function split(cls: string): { variants: string[]; utility: string } {
	const parts: string[] = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i < cls.length; i++) {
		if (cls[i] === '[' || cls[i] === '(') depth++;
		else if (cls[i] === ']' || cls[i] === ')') depth--;
		else if (cls[i] === ':' && depth === 0) {
			parts.push(cls.slice(start, i));
			start = i + 1;
		}
	}
	const utility = cls.slice(start).replace(/^!|!$/g, '').replace(/^-/, '');
	return { variants: parts, utility };
}

type ClassResult = { issue?: Omit<Issue, 'line'>; paint?: { slot: 'text' | 'bg'; paint: Paint }; size?: string; bold?: boolean };

/** Reads one Tailwind utility (without its variants). */
function readClass(utility: string, reference: Reference, variants: string[] = []): ClassResult {
	// depth
	const shadow = utility.match(/^(drop-)?shadow(?:-(2xs|xs|sm|md|lg|xl|2xl|inner|none))?$/);
	if (shadow) {
		const size = shadow[2] ?? '';
		if (size === 'none' || (!shadow[1] && ['', 'xs', 'sm', 'md', 'lg'].includes(size))) return {};
		return { issue: { severity: reference.flat ? 'should' : 'could', topic: 'shadow', text: `\`${utility}\` is Tailwind's own shadow, not the brand's: ${shadowAdvice(reference)}.` } };
	}
	const arbitraryShadow = utility.match(/^(?:drop-)?shadow-\[(.+)\]$/);
	if (arbitraryShadow && !/^var\(--shadow/.test(arbitraryShadow[1]))
		return { issue: { severity: 'should', topic: 'shadow', text: `\`${utility}\` is a shadow of its own: ${shadowAdvice(reference)}.` } };

	// corners
	const rounded = utility.match(/^rounded(-(?:tl|tr|br|bl|ss|se|es|ee|t|r|b|l|s|e))?(?:-(.+))?$/);
	if (rounded) {
		const size = rounded[2];
		if (!size || ['none', 'sm', 'md', 'lg', 'xl', '2xl', 'full'].includes(size)) return {};
		if (TAILWIND_RADII[size] !== undefined) {
			const advice = radiusAdvice(reference, TAILWIND_RADII[size], false);
			return { issue: { severity: 'could', topic: 'radius', text: `\`${utility}\` is Tailwind's fixed ${TAILWIND_RADII[size]} px, not a step of the brand's radius scale: ${advice.exact ? `write ${advice.exact}` : advice.around}.` } };
		}
		const inner = size.match(/^\[(.+)\]$/)?.[1]?.replace(/_/g, ' ');
		if (!inner || /var\(--radius/.test(inner) || isFull(inner)) return {};
		const px = pixels(inner);
		if (px === undefined || px === 0) return {};
		const advice = radiusAdvice(reference, px, false);
		return advice.exact
			? { issue: { severity: 'could', topic: 'radius', text: `\`${utility}\` is a step of the scale written as a fixed value: write ${advice.exact}, so it follows the brand's radius.` } }
			: { issue: { severity: 'should', topic: 'radius', text: `\`${utility}\` is not a step of the brand's radius scale: ${advice.around}.` } };
	}

	// motion
	const duration = utility.match(/^duration-(\d+|\[(.+)\])$/);
	if (duration) {
		if (duration[2] && /var\(--duration/.test(duration[2])) return {};
		const ms = duration[2] ? millis(duration[2].replace(/_/g, '')) : Number(duration[1]);
		if (ms === undefined || ms === 0 || brandSpeed(reference, ms)) return {};
		return { issue: { severity: 'should', topic: 'motion', text: `\`${utility}\` is not the brand's duration (${reference.durationCss}): drop it, every \`transition-*\` utility already moves at the brand's speed.` } };
	}
	const ease = utility.match(/^ease-(linear|in|out|in-out|\[(.+)\])$/);
	if (ease) {
		if (ease[2] && (/var\(--easing/.test(ease[2]) || brandCurve(reference, ease[2]))) return {};
		return { issue: { severity: ease[2] ? 'should' : 'could', topic: 'motion', text: `\`${utility}\` is not the brand's curve: drop it (\`transition-*\` already uses it) or write \`ease-brand\` (${reference.easing}).` } };
	}

	// type
	const font = utility.match(/^font-(.+)$/);
	if (font) {
		const rest = font[1];
		if (['sans', 'mono', 'heading'].includes(rest) || WEIGHTS.has(rest)) return { bold: ['semibold', 'bold', 'extrabold', 'black'].includes(rest) };
		if (rest === 'serif')
			return { issue: { severity: 'should', topic: 'type', text: `\`font-serif\` is the reader's system serif, not a brand face: ${FACE_ADVICE(reference)}.` } };
		const inner = rest.match(/^\[(.+)\]$/)?.[1];
		if (!inner || /^\d+$/.test(inner) || /var\(--font/.test(inner) || /^weight:/.test(inner)) return { bold: Number(inner) >= 600 };
		const family = inner.replace(/^family-name:/, '').replace(/_/g, ' ').split(',')[0].replace(/^["']|["']$/g, '').trim();
		const face = brandFace(reference, family);
		return face
			? { issue: { severity: 'could', topic: 'type', text: `\`${utility}\` names the brand face ${family} directly: write \`${face}\`, so it follows the brand.` } }
			: { issue: { severity: 'should', topic: 'type', text: `\`${utility}\`: ${family} is not one of the brand's faces: ${FACE_ADVICE(reference)}.` } };
	}

	// colour
	const colour = utility.match(COLOUR_UTILITY);
	if (!colour) return {};
	const prefix = colour[1];
	const [, rest, opacity] = colour[2].match(/^(.*?)(?:\/(\d+|\[[^\]]+\]))?$/) ?? [];
	const alpha = opacity ? Math.min(1, Number(opacity.replace(/[[\]%]/g, '')) / (opacity.includes('.') ? 1 : 100)) || 1 : 1;
	const slot: 'text' | 'bg' | undefined = prefix === 'text' ? 'text' : prefix === 'bg' ? 'bg' : undefined;
	if (prefix === 'text' && SIZES.includes(rest)) return { size: rest };
	if (PASSING.has(rest)) return {};
	const tokenOf = (name: string) => (TOKENS as readonly string[]).includes(name) ? (name as Token) : undefined;
	const token = tokenOf(rest);
	if (token) return slot ? { paint: { slot, paint: { label: utility, light: reference.tokens.light[token], dark: reference.tokens.dark[token], alpha, token } } } : {};

	let hex: string | undefined;
	const written = utility;
	const inner = rest.match(/^\[(.+)\]$/)?.[1];
	if (inner) {
		const value = inner.replace(/^color:/, '').replace(/_/g, ' ');
		const variable = value.match(/^var\(--(?:color-)?([\w-]+)\)$/);
		if (variable) {
			const named = tokenOf(variable[1]);
			return named && slot ? { paint: { slot, paint: { label: utility, light: reference.tokens.light[named], dark: reference.tokens.dark[named], alpha, token: named } } } : {};
		}
		if (/var\(/.test(value)) return {};
		hex = hexOf(value);
		if (!hex) return {};
	} else if (rest === 'white' || rest === 'black') {
		hex = rest === 'white' ? '#ffffff' : '#000000';
	} else if (TAILWIND_COLOURS[rest]) {
		hex = TAILWIND_COLOURS[rest];
	} else return {};

	const valueAlpha = inner ? alphaOf(inner.replace(/_/g, ' ')) : 1;
	const paint = slot ? { slot, paint: { label: utility, light: hex, dark: hex, alpha: alpha * valueAlpha } } : undefined;
	// White and black pass where they are a token's value, or as a see-through overlay (bg-black/50).
	if ((isWhite(hex) || isBlack(hex)) && (isToken(reference, hex) || alpha * valueAlpha < 1)) return { paint };
	const paints = paintsOf(prefix);
	const palette = !inner && rest !== 'white' && rest !== 'black' ? " (Tailwind's palette)" : '';
	const described = describe(reference, written, hex, paints, palette);
	// The answer keeps the variants: hover:bg-indigo-500 becomes hover:bg-primary/90.
	const states = variants.filter((variant) => /^(hover|active|focus|focus-visible|group-hover|peer-hover)$/.test(variant));
	const pressed = prefix === 'bg' && states.length > 0 && /^(primary|secondary|destructive)$/.test(described.token) ? (described.token === 'secondary' ? '/80' : '/90') : '';
	const lead = variants.length ? `${variants.join(':')}:` : '';
	return {
		paint,
		issue: {
			severity: 'should',
			topic: 'colour',
			text: described.fits ? `${described.what}: write ${either(`${lead}${prefix}-ROLE${pressed}`, described)}.` : `${described.what}: ${PICK}.`
		}
	};
}

// ---------------------------------------------------------------- contrast

const LARGE = new Set(['2xl', '3xl', '4xl', '5xl', '6xl', '7xl', '8xl', '9xl']);

/** The text role that reads on a background: its `-foreground` partner, or the best of the text roles. */
function partnerFor(reference: Reference, bg: Paint): string {
	// A fixed background near a role is that role, and should become it with its partner.
	const near = bg.token ? undefined : nearestRole(reference, bg.light, 'bg');
	const token = bg.token ?? (near && near.distance < CLOSE ? near.token : undefined);
	if (token) {
		const partner = `${token}-foreground`;
		if ((TOKENS as readonly string[]).includes(partner)) return partner;
		if (['background', 'muted', 'border', 'input'].includes(token)) return 'foreground';
	}
	const candidates: Token[] = ['foreground', 'primary-foreground', 'background', 'muted-foreground'];
	return candidates
		.map((candidate) => ({ token: candidate, ratio: contrast(reference.tokens.light[candidate], bg.light) }))
		.sort((a, b) => b.ratio - a.ratio)[0].token;
}

/** A contrast issue for one element, if its text cannot be read on its background. */
function pairIssue(reference: Reference, text: { light: Paint; dark: Paint }, bg: { light: Paint; dark: Paint }, large: boolean, css: boolean): Omit<Issue, 'line'> | undefined {
	const needed = large ? 3 : 4.5;
	const failing: Mode[] = [];
	const measured: string[] = [];
	for (const mode of ['light', 'dark'] as Mode[]) {
		const fg = text[mode];
		const back = bg[mode];
		const behind = over(back[mode], back.alpha, reference.tokens[mode].background);
		const ratio = contrast(over(fg[mode], fg.alpha, behind), behind);
		if (ratio < needed) {
			failing.push(mode);
			measured.push(`${ratio}:1 in ${mode}`);
		}
	}
	if (!failing.length) return undefined;
	const textLabel = text.light === text.dark ? text.light.label : `${text.light.label} / ${text.dark.label}`;
	const bgLabel = bg.light === bg.dark ? bg.light.label : `${bg.light.label} / ${bg.dark.label}`;
	const said = `\`${textLabel}\` on \`${bgLabel}\` measures ${measured.join(' and ')} (needs ${needed}:1)`;
	const onlyDark = failing.length === 1 && failing[0] === 'dark';
	// A fixed colour beside a role reads in light and breaks in dark: the fix is to make it the role it equals.
	if (onlyDark) {
		for (const [side, other, slot] of [[bg, text, 'bg'], [text, bg, 'text']] as const) {
			if (side.light.token || side.light !== side.dark || !other.light.token) continue;
			const near = nearestRole(reference, side.light.light, slot);
			if (near.distance >= SAME) continue;
			const write = css ? `\`var(--${near.token})\`` : `\`${slot}-${near.token}\``;
			return { severity: 'must', topic: 'contrast', text: `${said}: \`${side.light.label}\` stays the same in dark mode while \`${other.light.label}\` changes; write ${write}, the role it equals, so both switch.` };
		}
	}
	const partner = partnerFor(reference, bg[onlyDark ? 'dark' : 'light']);
	const prefix = onlyDark && bg.light !== bg.dark && !css ? 'dark:' : '';
	return { severity: 'must', topic: 'contrast', text: `${said}: use ${css ? `\`color: var(--${partner})\`` : `\`${prefix}text-${partner}\``}.` };
}

/** A colour value in CSS as a paint: a role through `var(--role)`, or a fixed value. */
function cssPaint(reference: Reference, value: string): Paint | undefined {
	// Relative colours (oklch(from var(--primary) ...)) and mixes are something else again.
	if (/\bfrom\b|color-mix|gradient/i.test(value)) return undefined;
	const variable = value.match(/var\(--(?:color-)?([\w-]+)/);
	if (variable) {
		if (!(TOKENS as readonly string[]).includes(variable[1])) return undefined;
		const token = variable[1] as Token;
		return { label: value.trim(), light: reference.tokens.light[token], dark: reference.tokens.dark[token], alpha: 1, token };
	}
	const literal = value.match(/#[0-9a-f]{3,8}\b|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([^)]*\)|^\s*[a-z]+\s*$/i)?.[0];
	const hex = literal && hexOf(literal);
	return hex ? { label: value.trim(), light: hex, dark: hex, alpha: alphaOf(literal) } : undefined;
}

// ---------------------------------------------------------------- what lies behind a text

/** An element's opening tag, and the element it sits in (-1 at the top). */
type Tag = { start: number; end: number; name: string; parent: number; media?: boolean };

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

/**
 * The opening tags of the markup with their nesting, from a plain stack of open tags. Not a parser:
 * a generic or a comparison in script code can pass for a tag, which only ever makes the check
 * say less (an unknown element in between ends the search for a background).
 */
function tagsOf(code: string): Tag[] {
	const tags: Tag[] = [];
	const open: number[] = [];
	let past = 0;
	for (const match of code.matchAll(/<(\/?)([A-Za-z][\w.:-]*)/g)) {
		const start = match.index ?? 0;
		// Inside the attributes of the tag before (a JSX prop holding markup).
		if (start < past) continue;
		const name = match[2];
		if (match[1]) {
			const at = open.findLastIndex((index) => tags[index].name === name);
			if (at >= 0) open.length = at;
			continue;
		}
		let end = -1;
		let quote = '';
		let depth = 0;
		for (let i = start + match[0].length; i < code.length && i < start + 8000; i++) {
			const c = code[i];
			if (quote) {
				if (c === quote) quote = '';
				continue;
			}
			if (c === '"' || c === "'" || c === '`') quote = c;
			else if (c === '{') depth++;
			else if (c === '}') depth--;
			else if (c === '<' && depth <= 0) break;
			else if (c === '>' && depth <= 0) {
				end = i + 1;
				break;
			}
		}
		if (end < 0) continue;
		past = end;
		const parent = open.at(-1) ?? -1;
		const lower = name.toLowerCase();
		if (parent >= 0 && /^(img|image|picture|video|canvas)$/.test(lower)) tags[parent].media = true;
		tags.push({ start, end, name, parent });
		if (code[end - 2] !== '/' && !VOID.has(lower)) open.push(tags.length - 1);
	}
	return tags;
}

/** The tag an offset lies in (its attributes), or -1. */
function tagAt(tags: Tag[], at: number): number {
	let low = 0;
	let high = tags.length - 1;
	while (low < high) {
		const mid = (low + high + 1) >> 1;
		if (tags[mid].start <= at) low = mid;
		else high = mid - 1;
	}
	return tags.length && tags[low].start <= at && at < tags[low].end ? low : -1;
}

/** `bg-*` utilities that paint nothing: where the background sits, not what it is. */
const PLAIN_BG = /^bg-(auto|cover|contain|center|top|bottom|left|right|(?:left|right)-(?:top|bottom)|(?:top|bottom)-(?:left|right)|no-repeat|repeat(?:-.+)?|fixed|local|scroll|none|transparent|inherit|current|(?:clip|origin|blend|opacity|position|size)-.+)$/;

/** A CSS rule's selector and the at-rules or rules it is nested in, by the offset of its brace. */
function rulesOf(part: string): Map<number, { selector: string; within: string[] }> {
	const rules = new Map<number, { selector: string; within: string[] }>();
	const open: string[] = [];
	let from = 0;
	for (let i = 0; i < part.length; i++) {
		const c = part[i];
		if (c === ';') from = i + 1;
		else if (c === '{') {
			const selector = part.slice(from, i).replace(/\s+/g, ' ').trim();
			rules.set(i, { selector, within: [...open] });
			open.push(selector);
			from = i + 1;
		} else if (c === '}') {
			open.pop();
			from = i + 1;
		}
	}
	return rules;
}

/** A rule whose colours hold for the element as it stands: no state, no dark-only rule, no keyframe, nothing nested in another rule. */
const plainRule = (rule: { selector: string; within: string[] }) =>
	Boolean(rule.selector) &&
	!/[,&]|^@|::|:(?:hover|focus|active|disabled|visited|checked|target|placeholder|selection|before|after|not|is|where|has)\b|\.dark\b|\[data-|^(?:from|to|\d+(?:\.\d+)?%)$/i.test(rule.selector) &&
	rule.within.every((outer) => /^@(?:layer|supports)\b/i.test(outer) || (/^@media\b/i.test(outer) && !/prefers-color-scheme/i.test(outer)));

const PAGE_RULE = /^(?:html|body|:root)$/i;

/** Roles that are surfaces of the page: the brand colour as text on them is the brand's own choice, not a slip. */
const QUIET = new Set<string>(['background', 'card', 'popover', 'muted', 'secondary', 'accent']);

// ---------------------------------------------------------------- the check

const COLOUR_LITERAL = /(?<![\w&#$-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\((?:[^()]|\([^()]*\))*\)/g;

const NAMED_COLOUR_PROPS = /^(color|background|background-color|border|border-(?:top|right|bottom|left)(?:-color)?|border-color|outline|outline-color|fill|stroke|stop-color|caret-color|text-decoration-color|accent-color)$/;

type Context = { kind: 'class'; utility: string } | { kind: 'prop'; prop: string } | { kind: 'attr'; name: string } | { kind: 'string' } | { kind: 'none' };

/** What a colour at this offset belongs to, from the text before it on its line. */
function contextAt(code: string, at: number): Context {
	const lineStart = code.lastIndexOf('\n', at - 1) + 1;
	const before = code.slice(Math.max(lineStart, at - 240), at);
	const arbitrary = before.match(/(?:^|[\s"'`:])!?-?([a-z][a-z0-9-]*?)-\[[^\]\s"'`]*$/);
	if (arbitrary) return { kind: 'class', utility: arbitrary[1] };
	const prop = before.match(/(--[\w-]+|[A-Za-z][\w-]*)["']?\s*:\s*[^;:{}]*$/);
	if (prop) return { kind: 'prop', prop: kebab(prop[1]) };
	const attr = before.match(/([\w:-]+)\s*=\s*\{?\s*["'`][^"'`=]*$/);
	if (attr) return { kind: 'attr', name: attr[1].toLowerCase() };
	if (/["'`]\s*$/.test(before)) return { kind: 'string' };
	return { kind: 'none' };
}

const themeName = (prop: string) => prop.replace(/^--(?:color-)?/, '');

/** Checks code against the brand. Never throws on odd input: what cannot be read is skipped. */
export function checkCode(source: string, reference: Reference, file = ''): Checked {
	const code = withoutComments(source);
	const lineOf = liner(code);
	const issues: Issue[] = [];
	const add = (at: number, issue: Omit<Issue, 'line'> | undefined) => {
		if (issue) issues.push({ ...issue, line: lineOf(at) });
	};
	const counted = { colours: 0, classes: 0, declarations: 0 };
	const logos = logoRegions(code, reference);
	const handled: [number, number][] = [];

	// Tailwind classes, and the contrast of each element they style.
	const groups = new Map<
		string,
		{ at: number; text: Record<Mode | 'base', Paint | undefined>; bg: Record<Mode | 'base', Paint | undefined>; size?: string; bold?: boolean; opaque?: boolean; overlay?: boolean; names: string[] }
	>();
	for (const string of classStrings(code)) {
		handled.push([string.at, string.at + string.text.length]);
		for (const match of string.text.matchAll(/\S+/g)) {
			const cls = match[0].replace(/^["'`,{}()]+|["'`,{}():]+$/g, '');
			if (!/^[!\-\w@[\]:/.#%()'",*=&>+~^|$]+$/.test(cls) || !/[a-z]/.test(cls) || cls.length > 200) continue;
			const at = string.at + (match.index ?? 0);
			counted.classes++;
			const { variants, utility } = split(cls);
			const result = readClass(utility, reference, variants);
			if (result.issue && !inside(logos, at)) add(at, { ...result.issue, text: variants.length ? result.issue.text.replace(`\`${utility}\``, `\`${cls}\``) : result.issue.text });
			const states = variants.filter((variant) => !/^(sm|md|lg|xl|2xl|dark)$/.test(variant));
			if (states.length) continue;
			const group = groups.get(string.group) ?? { at, text: { base: undefined, light: undefined, dark: undefined }, bg: { base: undefined, light: undefined, dark: undefined }, names: [] };
			const mode: Mode | 'base' = variants.includes('dark') ? 'dark' : 'base';
			if (result.paint) group[result.paint.slot][mode] = result.paint.paint;
			if (result.size) group.size = result.size;
			if (result.bold) group.bold = true;
			// A background that cannot be measured (a gradient, a picture, a colour of the project's own).
			if (!result.paint && ((/^bg-/.test(utility) && !PLAIN_BG.test(utility)) || /^(from|via|to)-/.test(utility))) group.opaque = true;
			// Laid over whatever is beneath it, which need not be its parent.
			if (utility === 'absolute' || utility === 'fixed') group.overlay = true;
			if (!variants.length) group.names.push(utility);
			groups.set(string.group, group);
		}
	}
	for (const group of groups.values()) {
		const text = { light: group.text.base, dark: group.text.dark ?? group.text.base };
		const bg = { light: group.bg.base, dark: group.bg.dark ?? group.bg.base };
		if (!text.light || !text.dark || !bg.light || !bg.dark) continue;
		const large = LARGE.has(group.size ?? '') || (group.size === 'xl' && Boolean(group.bold));
		add(group.at, pairIssue(reference, { light: text.light, dark: text.dark }, { light: bg.light, dark: bg.dark }, large, false));
	}

	// CSS: inline styles, <style> blocks, stylesheets, JSX style objects.
	const blocks = new Map<string, { at: number; text?: Paint; bg?: Paint; css: boolean; opaque?: boolean }>();
	for (const declaration of declarations(code, file)) {
		if (inside(logos, declaration.at)) continue;
		counted.declarations++;
		const { prop, value, at } = declaration;
		const lower = value.toLowerCase().trim();
		const said = `\`${prop}: ${value.length > 60 ? `${value.slice(0, 57)}...` : value}\``;

		if (prop.startsWith('--')) {
			const name = themeName(prop);
			if ((TOKENS as readonly string[]).includes(name)) {
				const token = name as Token;
				const hex = !/var\(/.test(value) && hexOf(value);
				if (hex && Math.min(gap(hex, reference.tokens.light[token]), gap(hex, reference.tokens.dark[token])) >= SAME * 2)
					add(at, { severity: 'should', topic: 'token', text: `${said} redefines a brand role; the brand's ${token} is \`${reference.tokens.light[token]}\` (light) / \`${reference.tokens.dark[token]}\` (dark): remove it, the theme sets it.` });
			} else if (name === 'radius') {
				const px = pixels(value);
				if (px !== undefined && Math.abs(px - reference.radius) > 0.5)
					add(at, { severity: 'should', topic: 'token', text: `${said} redefines the brand's radius (${reference.radiusCss}): remove it, the theme sets it.` });
			} else if (name === 'duration-entrance' && reference.entrance) {
				const ms = millis(value);
				if (ms !== undefined && Math.abs(ms - reference.entrance.duration) >= 1)
					add(at, { severity: 'should', topic: 'token', text: `${said} redefines the brand's entrance duration (${reference.entrance.durationCss}): remove it, the theme sets it.` });
			} else if (name === 'duration') {
				const ms = millis(value);
				if (ms !== undefined && Math.abs(ms - reference.duration) >= 1)
					add(at, { severity: 'should', topic: 'token', text: `${said} redefines the brand's duration (${reference.durationCss}): remove it, the theme sets it.` });
			}
			continue;
		}

		if (/^border(-(top|bottom)-(left|right)|-(start|end)-(start|end))?-radius$/.test(prop)) {
			if (/var\(--radius/.test(value)) continue;
			const lengths = value.split(/\s+|\//).filter((part) => part && !isFull(part));
			const px = lengths.map(pixels).find((n) => n !== undefined && n !== 0);
			if (px === undefined) continue;
			const advice = radiusAdvice(reference, px, true);
			add(
				at,
				advice.exact
					? { severity: 'could', topic: 'radius', text: `${said} is a step of the scale written as a fixed value: write ${advice.exact}, so it follows the brand.` }
					: { severity: 'should', topic: 'radius', text: `${said} is not a step of the brand's radius scale: ${advice.around}.` }
			);
			continue;
		}

		if (prop === 'box-shadow') {
			if (/^(none|initial|inherit|unset|0|var\(--shadow-[\w-]+\))$/.test(lower)) continue;
			add(at, { severity: 'should', topic: 'shadow', text: `${said} is a shadow of its own: ${shadowAdvice(reference)}.` });
			continue;
		}

		if (prop === 'transition' || prop === 'transition-duration' || prop === 'transition-timing-function') {
			if (/^(none|initial|inherit|unset)$/.test(lower)) continue;
			const bare = value.replace(/var\([^)]*\)/g, ' ');
			const times = [...bare.matchAll(/(?<![\w.-])\d*\.?\d+m?s\b/gi)].map((match) => millis(match[0])).filter((ms): ms is number => ms !== undefined);
			// In the shorthand the first time is the duration, a second one the delay.
			const duration = prop === 'transition-timing-function' ? undefined : times[0];
			const offSpeed = duration !== undefined && duration !== 0 && !brandSpeed(reference, duration);
			const curves = bare.match(/cubic-bezier\([^)]*\)|steps\([^)]*\)|\b(?:ease-in-out|ease-in|ease-out|ease|linear)\b/gi) ?? [];
			const offCurve = curves.some((curve) => !brandCurve(reference, curve));
			const write = declaration.jsx ? 'the class `transition-colors` (or `transition-all`)' : '`transition: <property> var(--duration) var(--easing)` or the class `transition-colors`';
			if (offSpeed) add(at, { severity: 'should', topic: 'motion', text: `${said} is not the brand's motion (${reference.durationCss} ${reference.easing}): write ${write}.` });
			else if (offCurve) add(at, { severity: 'could', topic: 'motion', text: `${said} is not the brand's curve (${reference.easing}): write \`var(--easing)\` or the class \`ease-brand\`.` });
			continue;
		}

		if (prop === 'font-family' || prop === 'font') {
			if (/var\(--font/.test(value) || /^(inherit|initial|unset)$/.test(lower)) continue;
			const families = (prop === 'font' ? (value.match(/["'][^"']+["']/g) ?? []) : value.split(',')).map((family) => family.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
			if (!families.length) continue;
			const face = families.map((family) => brandFace(reference, family)).find(Boolean);
			if (face) add(at, { severity: 'could', topic: 'type', text: `${said} names the brand face directly: write \`var(--${face})\` (the class \`${face}\`), so it follows the brand.` });
			else add(at, { severity: 'should', topic: 'type', text: `${said}: ${families[0]} is not one of the brand's faces: ${FACE_ADVICE(reference)} (\`var(--font-heading)\`, \`var(--font-sans)\`, \`var(--font-mono)\` in CSS).` });
			continue;
		}

		// A named colour (color: red) is not found by the colour scan below, which looks for #, rgb() and the like.
		if (NAMED_COLOUR_PROPS.test(prop)) {
			const word = value.trim().split(/\s+/).find((part) => /^[a-z]+$/i.test(part) && !/^(transparent|currentcolor|inherit|initial|unset|none|solid|dashed|dotted|double|auto|thin|medium|thick)$/i.test(part) && hexOf(part));
			const hex = word && hexOf(word);
			if (word && hex) {
				counted.colours++;
				const tokenEqual = (isWhite(hex) || isBlack(hex)) && isToken(reference, hex);
				if (!tokenEqual) {
					const described = describe(reference, word, hex, paintsOfProp(prop));
					add(at, { severity: 'should', topic: 'colour', text: described.fits ? `${described.what}: write ${either('var(--ROLE)', described)}.` : `${described.what}: ${PICK}.` });
				}
			}
		}

		if (prop === 'color' || prop === 'background' || prop === 'background-color' || prop === 'background-image') {
			const paint = prop === 'background-image' ? undefined : cssPaint(reference, value);
			// A background that is there but cannot be measured: a picture, a gradient, a variable of the project's own.
			const unknown = !paint && prop !== 'color' && !/^(none|transparent|inherit|initial|unset)$/.test(lower);
			if (!paint && !unknown) continue;
			const block = blocks.get(declaration.block) ?? { at, css: !declaration.jsx };
			if (unknown) block.opaque = true;
			else if (prop === 'color') block.text = paint;
			else block.bg = paint;
			blocks.set(declaration.block, block);
		}
	}
	for (const block of blocks.values())
		if (block.text && block.bg) add(block.at, pairIssue(reference, { light: block.text, dark: block.text }, { light: block.bg, dark: block.bg }, false, true));

	// Text that names no background of its own stands on what lies behind it: the nearest element
	// around it that paints one, else the page. Where that cannot be told (a picture, a gradient, a
	// component, a see-through layer), nothing is said.
	const pageOf = (css: boolean): Paint => ({
		label: css ? 'the page, var(--background)' : 'the page, bg-background',
		light: reference.tokens.light.background,
		dark: reference.tokens.dark.background,
		alpha: 1,
		token: 'background'
	});
	const brandsOwn = (text: Paint, bg: Paint) => text.token === 'primary' && bg.token !== undefined && QUIET.has(bg.token);

	// Stylesheets: `.box p` stands on what `.box` paints.
	type Rule = { selector: string; text?: Paint; bg?: Paint; opaque?: boolean; at: number; plain: boolean };
	const sheets = new Map<number, Rule[]>();
	for (const [from, to] of cssRegions(code, file)) {
		const rules = rulesOf(code.slice(from, to));
		const list: Rule[] = [];
		for (const [key, block] of blocks) {
			const [, brace, region] = key.match(/^css(\d+)@(\d+)$/) ?? [];
			if (brace === undefined || Number(region) !== from) continue;
			const rule = rules.get(Number(brace));
			if (rule) list.push({ selector: rule.selector, text: block.text, bg: block.bg, opaque: block.opaque, at: block.at, plain: plainRule(rule) });
		}
		sheets.set(from, list);
	}
	/** What a class paints by a rule of this file's own CSS (`.hero { background: ... }`). */
	const byClass = new Map<string, Paint | 'unknown'>();
	for (const list of sheets.values())
		for (const rule of list) {
			const name = rule.selector.match(/^\.([\w-]+)$/)?.[1];
			if (name && (rule.bg || rule.opaque)) byClass.set(name, rule.plain && rule.bg && rule.bg.alpha >= 1 ? rule.bg : 'unknown');
		}
	const markupPaints = [...groups.values()].some((group) => group.bg.base || group.bg.dark || group.opaque) || [...blocks].some(([key, block]) => !key.startsWith('css') && (block.bg || block.opaque));
	for (const list of sheets.values()) {
		const paintsBehind = list.filter((rule) => rule.bg || rule.opaque);
		const own = list.find((rule) => rule.plain && PAGE_RULE.test(rule.selector) && rule.bg && rule.bg.alpha >= 1)?.bg;
		for (const rule of list) {
			if (!rule.plain || !rule.text || rule.bg || rule.opaque) continue;
			const around = paintsBehind
				.filter((other) => other.selector === rule.selector || (rule.selector.startsWith(other.selector) && /^\s*[\s>]/.test(rule.selector.slice(other.selector.length))))
				.sort((a, b) => b.selector.length - a.selector.length)[0];
			let bg: Paint | undefined;
			if (around) bg = around.plain && around.bg && around.bg.alpha >= 1 ? around.bg : undefined;
			// With backgrounds painted elsewhere in the file, which one this text stands on cannot be told.
			else if (!markupPaints && paintsBehind.every((other) => PAGE_RULE.test(other.selector))) bg = paintsBehind.length ? own : pageOf(true);
			if (!bg || brandsOwn(rule.text, bg)) continue;
			add(rule.at, pairIssue(reference, { light: rule.text, dark: rule.text }, { light: bg, dark: bg }, false, true));
		}
	}

	// Markup: text takes the background of the nearest element around it that has one.
	const tags = tagsOf(code);
	type Worn = { at: number; text: Record<Mode | 'base', Paint | undefined>; bg: Record<Mode | 'base', Paint | undefined>; size?: string; bold?: boolean; opaque?: boolean; overlay?: boolean; measured?: boolean; css: boolean; names: string[] };
	const worn = new Map<number, Worn>();
	const wornAt = (at: number): Worn | undefined => {
		const index = tagAt(tags, at);
		if (index < 0) return undefined;
		const entry = worn.get(index) ?? { at, text: { base: undefined, light: undefined, dark: undefined }, bg: { base: undefined, light: undefined, dark: undefined }, css: false, names: [] };
		worn.set(index, entry);
		return entry;
	};
	for (const group of groups.values()) {
		const entry = wornAt(group.at);
		if (!entry) continue;
		for (const mode of ['base', 'dark'] as const) {
			entry.text[mode] ??= group.text[mode];
			entry.bg[mode] ??= group.bg[mode];
		}
		entry.size ??= group.size;
		entry.bold ||= group.bold;
		entry.opaque ||= group.opaque;
		entry.overlay ||= group.overlay;
		entry.names.push(...group.names);
		// Already measured above, text and background on the one element.
		if (group.text.base && group.bg.base) entry.measured = true;
	}
	for (const [key, block] of blocks) {
		if (key.startsWith('css')) continue;
		const entry = wornAt(block.at);
		if (!entry) continue;
		if (block.text && !entry.text.base) {
			entry.text.base = block.text;
			entry.css = true;
		}
		entry.bg.base ??= block.bg;
		entry.opaque ||= block.opaque;
		if (block.text && block.bg) entry.measured = true;
	}
	const behind = (index: number, mode: Mode): Paint | undefined => {
		for (let i = index, hops = 0; i >= 0 && hops < 80; i = tags[i].parent, hops++) {
			const entry = worn.get(i);
			const own = (mode === 'dark' ? entry?.bg.dark : undefined) ?? entry?.bg.base;
			if (own) return own.alpha >= 1 ? own : undefined;
			if (entry?.opaque || entry?.overlay) return undefined;
			const styled = entry?.names.map((name) => byClass.get(name)).find(Boolean);
			if (styled) return styled === 'unknown' ? undefined : styled;
			// A component paints what it likes, and text beside a picture may lie on it.
			if (/^[A-Z]/.test(tags[i].name) || /[.:-]/.test(tags[i].name)) return undefined;
			if (tags[i].media && i !== index) return undefined;
		}
		return undefined;
	};
	/** Whether every element around this one is plain markup with no background: then it stands on the page. */
	const onPage = (index: number): boolean => {
		for (let i = index, hops = 0; i >= 0; i = tags[i].parent, hops++) {
			const entry = worn.get(i);
			if (hops >= 80 || entry?.bg.base || entry?.bg.dark || entry?.opaque || entry?.overlay) return false;
			if (entry?.names.some((name) => byClass.has(name))) return false;
			if (/^[A-Z]/.test(tags[i].name) || /[.:-]/.test(tags[i].name) || (tags[i].media && i !== index)) return false;
		}
		return true;
	};
	for (const [index, entry] of worn) {
		if (entry.measured || inside(logos, entry.at)) continue;
		const text = { light: entry.text.base, dark: entry.text.dark ?? entry.text.base };
		if (!text.light || !text.dark) continue;
		const page = onPage(index) ? pageOf(entry.css) : undefined;
		const bg = { light: page ?? behind(index, 'light'), dark: page ?? behind(index, 'dark') };
		if (!bg.light || !bg.dark || brandsOwn(text.light, bg.light)) continue;
		const large = LARGE.has(entry.size ?? '') || (entry.size === 'xl' && Boolean(entry.bold));
		add(entry.at, pairIssue(reference, { light: text.light, dark: text.dark }, { light: bg.light, dark: bg.dark }, large, entry.css));
	}

	// Colour values wherever they stand: CSS values, inline styles, SVG attributes, strings in code.
	for (const match of code.matchAll(COLOUR_LITERAL)) {
		const at = match.index ?? 0;
		const written = match[0];
		if (inside(logos, at)) continue;
		if (/var\(/.test(written)) continue;
		const context = contextAt(code, at);
		if (context.kind === 'none') continue;
		if (context.kind === 'class' && inside(handled, at)) continue;
		if (context.kind === 'prop' && (context.prop.startsWith('--') && (TOKENS as readonly string[]).includes(themeName(context.prop)))) continue;
		if (context.kind === 'prop' && /shadow/.test(context.prop)) continue;
		if (context.kind === 'class' && /shadow/.test(context.utility)) continue;
		if (context.kind === 'attr' && /^(href|src|id|for|to|xlink:href|action|name)$/.test(context.name)) continue;
		const hex = hexOf(written);
		if (!hex) continue;
		counted.colours++;
		if ((isWhite(hex) || isBlack(hex)) && (isToken(reference, hex) || alphaOf(written) < 1)) continue;
		const paints = context.kind === 'class' ? paintsOf(context.utility) : context.kind === 'prop' ? paintsOfProp(context.prop) : context.kind === 'attr' ? paintsOfProp(context.name) : 'any';
		const described = describe(reference, written, hex, paints);
		let write: string;
		const utility = paints === 'text' ? 'text' : paints === 'bg' ? 'bg' : paints === 'border' ? 'border' : '';
		if (context.kind === 'class') write = either(`${context.utility}-ROLE`, described);
		else if (context.kind === 'attr' && /^(fill|stroke|stop-color|color)$/.test(context.name))
			write = `\`${context.name}="currentColor"\` with the class \`text-${described.token}\` on the element (or \`${context.name === 'stroke' ? 'stroke' : 'fill'}-${described.token}\`)`;
		else if (context.kind === 'prop' && /^(primary|secondary|accent|muted|background|foreground|brand|destructive)/.test(context.prop) && !/-/.test(context.prop))
			write = `\`var(--${described.token})\`; better, do not keep a second set of colours: use the brand's roles (\`bg-${described.token}\`) where they are used`;
		else write = `\`var(--${described.token})\`${utility ? ` / \`${utility}-${described.token}\`` : ''}${described.or ? ` (or the role ${described.or})` : ''}`;
		add(at, { severity: 'should', topic: 'colour', text: described.fits ? `${described.what}: write ${write}.` : `${described.what}: ${PICK}.` });
	}

	return { issues, counted };
}

// ---------------------------------------------------------------- the answer

const ORDER: Record<Severity, number> = { must: 0, should: 1, could: 2 };
const TOPIC_ORDER: Topic[] = ['contrast', 'colour', 'token', 'type', 'radius', 'shadow', 'motion'];

/** Lines that say the same thing are one line, with all their line numbers. */
export function grouped(issues: Issue[]): { severity: Severity; topic: Topic; lines: number[]; text: string }[] {
	const byText = new Map<string, { severity: Severity; topic: Topic; lines: number[]; text: string }>();
	for (const issue of issues) {
		const entry = byText.get(issue.text) ?? { severity: issue.severity, topic: issue.topic, lines: [], text: issue.text };
		if (!entry.lines.includes(issue.line)) entry.lines.push(issue.line);
		byText.set(issue.text, entry);
	}
	return [...byText.values()]
		.map((entry) => ({ ...entry, lines: entry.lines.sort((a, b) => a - b) }))
		.sort(
			(a, b) =>
				ORDER[a.severity] - ORDER[b.severity] ||
				TOPIC_ORDER.indexOf(a.topic) - TOPIC_ORDER.indexOf(b.topic) ||
				b.lines.length - a.lines.length ||
				a.lines[0] - b.lines[0]
		);
}

const linesText = (lines: number[]) =>
	lines.length === 1 ? `line ${lines[0]}` : lines.length <= 4 ? `lines ${lines.join(', ')}` : `lines ${lines.slice(0, 3).join(', ')} and ${lines.length - 3} more`;

/** At most this many lines in an answer; the rest is counted. */
const SHOWN = 20;

/** The answer for a coding agent: most important first, each line what to write instead. */
export function report(checked: Checked, file = ''): string {
	const where = file ? ` in ${file}` : '';
	const { colours, classes, declarations } = checked.counted;
	const looked = `${classes} classes, ${declarations} style declarations, ${colours} colour values`;
	if (!checked.issues.length) {
		if (!colours && !classes && !declarations)
			return `Nothing off brand found${where}, but there was nothing to check: no classes, styles or colour values. Send the file's code as it is (CSS, HTML, JSX, TSX, Svelte or Vue).`;
		return `Nothing off brand found${where} (checked ${looked}).`;
	}
	const entries = grouped(checked.issues);
	const count = (severity: Severity) => entries.filter((entry) => entry.severity === severity).length;
	const parts = [
		count('must') && `${count('must')} must be fixed (text that cannot be read)`,
		count('should') && `${count('should')} should be`,
		count('could') && `${count('could')} could be`
	].filter(Boolean);
	const lines = [
		`${entries.length} ${entries.length === 1 ? 'thing is' : 'things are'} off brand${where}: ${parts.join(', ')}. Most important first; each says what to write instead.`,
		...entries.slice(0, SHOWN).map((entry, i) => `${i + 1}. [${entry.severity}] ${linesText(entry.lines)}: ${entry.text}`)
	];
	if (entries.length > SHOWN) lines.push(`... and ${entries.length - SHOWN} more of the same kinds.`);
	lines.push('Fix these and run check_on_brand again until it is clean.');
	return lines.join('\n');
}
