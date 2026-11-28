/**
 * The words of a PDF as lines and paragraphs. A PDF does not store lines: it places runs of text
 * at positions. These functions put runs that sit on one baseline back into lines, lines back
 * into paragraphs, and pick the headlines (lines well above body size). Pure, so it can be tested
 * without a PDF.
 */

/** A run of text as placed on a page. `y` is the baseline, measured from the top of the page, in points. */
export type Run = { text: string; font: string; size: number; x: number; y: number; width: number; eol: boolean };

export type Line = { text: string; page: number; size: number; x: number; y: number };

/** A gap wider than this many times the type size starts a new line (columns, swatches side by side). */
const COLUMN_GAP = 3;

/** Puts the runs of one page into lines, in reading order as the PDF gives them. */
export function linesOf(runs: Run[], page: number): Line[] {
	const lines: Line[] = [];
	let current: { parts: string[]; letters: Map<number, number>; x: number; y: number; end: number } | undefined;
	const finish = () => {
		if (!current) return;
		const text = current.parts.join('').replace(/\s+/g, ' ').trim();
		if (text) {
			const size = [...current.letters].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
			lines.push({ text, page, size, x: current.x, y: current.y });
		}
		current = undefined;
	};
	for (const run of runs) {
		const size = run.size || 1;
		if (current && (Math.abs(run.y - current.y) > size * 0.5 || (run.text.trim() && run.x - current.end > size * COLUMN_GAP))) finish();
		if (run.text) {
			current ??= { parts: [], letters: new Map(), x: run.x, y: run.y, end: run.x };
			current.parts.push(run.text);
			const letters = run.text.replace(/\s/g, '').length;
			if (letters) {
				const key = Math.round(size * 2) / 2;
				current.letters.set(key, (current.letters.get(key) ?? 0) + letters);
			}
			current.end = Math.max(current.end, run.x + run.width);
		}
		if (run.eol) finish();
	}
	finish();
	return lines;
}

/** The size that sets the most letters: the body text's size. */
export function bodySize(lines: Line[]): number {
	const letters = new Map<number, number>();
	for (const line of lines) letters.set(line.size, (letters.get(line.size) ?? 0) + line.text.length);
	return [...letters].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

/** Lines that follow each other in the same size and close together are one paragraph. */
export function paragraphsOf(lines: Line[]): Line[] {
	const paragraphs: Line[] = [];
	for (const line of lines) {
		const last = paragraphs[paragraphs.length - 1];
		const gap = last ? line.y - last.y : Infinity;
		if (last && last.page === line.page && Math.abs(last.size - line.size) <= last.size * 0.1 && gap > 0 && gap <= line.size * 1.9)
			paragraphs[paragraphs.length - 1] = { ...last, text: `${last.text}${/-$/.test(last.text) ? '' : ' '}${line.text}`, y: line.y };
		else paragraphs.push({ ...line });
	}
	return paragraphs;
}

/** How much bigger than body text a line must be to be a headline. */
const HEADLINE = 1.3;

/**
 * The copy of a PDF: headlines (lines well above body size) and body paragraphs, each once, in
 * order. Lines that are only a colour code, a number or a page marker are not copy.
 */
export function copyOf(lines: Line[], limit = 40): { headlines: string[]; body: string[]; buttons: string[] } {
	const body = bodySize(lines);
	const isCopy = (text: string) => /[a-z]{2}/i.test(text) && !/^(#[0-9a-f]{3,8}|rgb|cmyk|pantone|page \d+)/i.test(text);
	const headlines = [
		...new Set(lines.filter((line) => body && line.size >= body * HEADLINE && line.text.length <= 120 && isCopy(line.text)).map((line) => line.text))
	];
	const paragraphs = [
		...new Set(
			paragraphsOf(lines.filter((line) => !body || line.size < body * HEADLINE))
				.map((line) => line.text)
				.filter((text) => isCopy(text) && text.split(' ').length >= 4)
		)
	];
	return { headlines: headlines.slice(0, limit), body: paragraphs.slice(0, limit).map((text) => (text.length > 600 ? `${text.slice(0, 597)}…` : text)), buttons: [] };
}

/**
 * The readable text of the whole document: each page under a "Page n" line, each page capped,
 * the whole capped at `max` characters. Says whether anything had to be left out.
 */
export function documentText(pages: Line[][], perPage: number, max: number): { text: string; cut: boolean } {
	let text = '';
	let cut = false;
	pages.forEach((lines, index) => {
		if (!lines.length || text.length >= max) {
			if (lines.length) cut = true;
			return;
		}
		let body = paragraphsOf(lines)
			.map((line) => line.text)
			.join('\n');
		if (body.length > perPage) {
			body = `${body.slice(0, perPage - 1)}…`;
			cut = true;
		}
		text += `${text ? '\n\n' : ''}Page ${lines[0]?.page ?? index + 1}\n${body}`;
	});
	if (text.length > max) {
		text = `${text.slice(0, max - 1)}…`;
		cut = true;
	}
	return { text, cut };
}
