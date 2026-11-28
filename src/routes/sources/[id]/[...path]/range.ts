/**
 * Reads the `Range` header of a request for a file of known size, so a film can be sought and a
 * browser can fetch the part it needs. Only one range is answered; for several, or for a header
 * this does not understand, the whole file is sent, which the HTTP rules allow.
 */

/** `whole`: send everything. `part`: bytes `start` to `end`, both included. `none`: nothing of it exists (416). */
export type Wanted = { kind: 'whole' } | { kind: 'part'; start: number; end: number } | { kind: 'none' };

export function wantedRange(header: string | null, size: number): Wanted {
	const match = header?.trim().match(/^bytes=(\d*)-(\d*)$/i);
	if (!match) return { kind: 'whole' };
	const [, from, to] = match;
	if (!from && !to) return { kind: 'whole' };
	if (!from) {
		// The last `to` bytes.
		const length = Number(to);
		if (length === 0 || size === 0) return { kind: 'none' };
		return { kind: 'part', start: Math.max(0, size - length), end: size - 1 };
	}
	const start = Number(from);
	if (start >= size || (to && Number(to) < start)) return { kind: 'none' };
	return { kind: 'part', start, end: to ? Math.min(Number(to), size - 1) : size - 1 };
}
