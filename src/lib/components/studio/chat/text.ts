/**
 * The assistant's words, taken apart for the page and for the speaker. A reply is model output, so
 * it is never put into the page as HTML: it is cut into paragraphs, list items and bold or code
 * runs, and the page writes each piece as text. For speaking, the same reply is cut down to what
 * a person can take in by ear (the studio's voice says one short sentence; the rest is on screen).
 * Nothing here touches the page.
 */

export type Run = { text: string; bold?: boolean; code?: boolean };
export type Block = { kind: 'paragraph'; runs: Run[] } | { kind: 'list'; ordered: boolean; items: Run[][] };

/** `**bold**` and `` `code` `` inside a line. An unclosed mark (mid-stream) stays as it is. */
export function runs(line: string): Run[] {
	const out: Run[] = [];
	const pattern = /\*\*([^*]+?)\*\*|__([^_]+?)__|`([^`]+?)`/g;
	let last = 0;
	for (const match of line.matchAll(pattern)) {
		if (match.index > last) out.push({ text: line.slice(last, match.index) });
		if (match[3] !== undefined) out.push({ text: match[3], code: true });
		else out.push({ text: match[1] ?? match[2], bold: true });
		last = match.index + match[0].length;
	}
	if (last < line.length) out.push({ text: line.slice(last) });
	return out.filter((run) => run.text);
}

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;

/** A reply as blocks: paragraphs (single line breaks kept) and lists. Headings are set as bold paragraphs. */
export function blocks(text: string): Block[] {
	const out: Block[] = [];
	let paragraph: string[] = [];
	const flush = () => {
		if (paragraph.length) out.push({ kind: 'paragraph', runs: runs(paragraph.join('\n')) });
		paragraph = [];
	};
	for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
		const line = raw.replace(/\s+$/, '');
		const bullet = BULLET.exec(line);
		const numbered = bullet ? null : NUMBERED.exec(line);
		if (bullet || numbered) {
			flush();
			const ordered = Boolean(numbered);
			const item = runs((bullet ?? numbered)![1]);
			const previous = out[out.length - 1];
			if (previous?.kind === 'list' && previous.ordered === ordered) previous.items.push(item);
			else out.push({ kind: 'list', ordered, items: [item] });
		} else if (!line.trim()) flush();
		else {
			const heading = /^#{1,6}\s+(.*)$/.exec(line);
			if (heading) {
				flush();
				out.push({ kind: 'paragraph', runs: [{ text: heading[1].replace(/\*\*/g, ''), bold: true }] });
			} else paragraph.push(line);
		}
	}
	flush();
	return out;
}

/** The reply as plain words: marks, links and list signs taken out. */
export function plain(text: string): string {
	return text
		.replace(/```[\s\S]*?```/g, ' ')
		.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
		.replace(/https?:\/\/\S+/g, 'the link on screen')
		.replace(/^\s*#{1,6}\s+/gm, '')
		.replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, '')
		.replace(/\*\*|__|`/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

/** Where sentences end: after . ! ? (and a closing quote or bracket), before a space. */
function sentences(text: string): string[] {
	return text.match(/[^.!?]+(?:[.!?]+["”’)\]]*|$)/g)?.map((part) => part.trim()).filter(Boolean) ?? [];
}

/**
 * What to say aloud of a reply: the first sentence, and a second one only if both together stay short.
 * Spoken replies are meant to be one short sentence; when the assistant wrote more, the rest is on
 * screen. A first sentence that is very long is cut at a word.
 */
export function spoken(text: string, max = 140): string {
	const parts = sentences(plain(text));
	if (!parts.length) return '';
	let said = parts[0];
	if (parts[1] && said.length + parts[1].length + 1 <= max) said += ` ${parts[1]}`;
	if (said.length <= max * 1.5) return said;
	const cut = said.slice(0, max);
	return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : max).replace(/[\s,;:–-]+$/, '')}.`;
}

/**
 * The person's words as the conversation shows them. A turn spoken in the guide is stored with a
 * first line from the page (`[screen] …`, what the person was looking at), which is for the
 * assistant and not something they said: it is left out here, and the stored turn stays as it is.
 */
export function ownWords(text: string): string {
	return text.replace(/^\[screen\][^\n]*(?:\n|$)/, '').trim();
}
