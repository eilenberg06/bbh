/**
 * What an MP4 or QuickTime (MOV) file says about itself in its boxes: length, picture size and the
 * codec of the picture. Read from the bytes alone, so a film the browser cannot decode (H.264 and
 * H.265 are missing from the open Chromium build) still gets its length and size. Pure.
 */

export type MovieFacts = {
	/** Length in seconds, if the file states it. */
	seconds?: number;
	/** Picture size as shown (after the track's scaling), if there is a picture track. */
	width?: number;
	height?: number;
	/** The picture's codec as the file names it (`avc1`, `hvc1`, `av01`, ...). */
	codec?: string;
	hasVideo: boolean;
	hasAudio: boolean;
};

/** Boxes that only hold other boxes, on the way to the ones we read. */
const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl']);

/** Plain names for the codecs a brand film is likely to use. */
const CODEC_NAMES: Record<string, string> = {
	avc1: 'H.264',
	avc3: 'H.264',
	hvc1: 'H.265/HEVC',
	hev1: 'H.265/HEVC',
	av01: 'AV1',
	vp08: 'VP8',
	vp09: 'VP9',
	mp4v: 'MPEG-4',
	apch: 'ProRes',
	apcn: 'ProRes',
	apcs: 'ProRes',
	apco: 'ProRes',
	ap4h: 'ProRes'
};

/** The plain name of a codec, or the code itself if we do not know it. */
export const codecName = (codec: string) => CODEC_NAMES[codec] ?? codec;

type Box = { type: string; start: number; end: number };

/** The boxes between `from` and `to`. Stops quietly at a box that runs past the end (a cut-off file). */
function boxes(bytes: Buffer, from: number, to: number): Box[] {
	const out: Box[] = [];
	let at = from;
	while (at + 8 <= to) {
		let size = bytes.readUInt32BE(at);
		const type = bytes.toString('latin1', at + 4, at + 8);
		let header = 8;
		if (size === 1) {
			if (at + 16 > to) break;
			size = Number(bytes.readBigUInt64BE(at + 8));
			header = 16;
		} else if (size === 0) size = to - at;
		if (size < header || at + size > to) break;
		out.push({ type, start: at + header, end: at + size });
		at += size;
	}
	return out;
}

/** True if the bytes look like an MP4 or QuickTime file. */
export function isMovie(bytes: Buffer): boolean {
	if (bytes.length < 12) return false;
	const type = bytes.toString('latin1', 4, 8);
	return ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(type);
}

/** What the file's boxes say, or `undefined` if it is no MP4 or MOV file or has no `moov` box. */
export function movieFacts(bytes: Buffer): MovieFacts | undefined {
	if (!isMovie(bytes)) return undefined;
	const facts: MovieFacts = { hasVideo: false, hasAudio: false };
	let found = false;

	const walk = (from: number, to: number, track?: { handler?: string; width?: number; height?: number; codec?: string }) => {
		for (const box of boxes(bytes, from, to)) {
			if (box.type === 'moov') found = true;
			if (box.type === 'trak') {
				const own: { handler?: string; width?: number; height?: number; codec?: string } = {};
				walk(box.start, box.end, own);
				if (own.handler === 'vide' && !facts.hasVideo) {
					facts.hasVideo = true;
					if (own.width && own.height) {
						facts.width = own.width;
						facts.height = own.height;
					}
					if (own.codec) facts.codec = own.codec;
				}
				if (own.handler === 'soun') facts.hasAudio = true;
			} else if (CONTAINERS.has(box.type)) walk(box.start, box.end, track);
			else if (box.type === 'mvhd' && box.end - box.start >= 32) {
				const version = bytes[box.start];
				const scale = bytes.readUInt32BE(box.start + (version === 1 ? 20 : 12));
				const length = version === 1 ? Number(bytes.readBigUInt64BE(box.start + 24)) : bytes.readUInt32BE(box.start + 16);
				// An unknown length is written as all ones.
				if (scale > 0 && length > 0 && length !== 0xffffffff) facts.seconds = Math.round((length / scale) * 100) / 100;
			} else if (box.type === 'tkhd' && track) {
				const version = bytes[box.start];
				const at = box.start + (version === 1 ? 88 : 76);
				if (at + 8 <= box.end) {
					const width = Math.round(bytes.readUInt32BE(at) / 65536);
					const height = Math.round(bytes.readUInt32BE(at + 4) / 65536);
					if (width > 0 && height > 0) {
						track.width = width;
						track.height = height;
					}
				}
			} else if (box.type === 'hdlr' && track && !track.handler && box.end - box.start >= 12) {
				// QuickTime has a second handler in `minf` (the data handler, `alis`); the first one, in `mdia`, says what the track is.
				track.handler = bytes.toString('latin1', box.start + 8, box.start + 12);
			} else if (box.type === 'stsd' && track && box.end - box.start >= 16) {
				track.codec = bytes.toString('latin1', box.start + 12, box.start + 16);
				// The sample entry also carries a coded size, for a track header that has none.
				const at = box.start + 8 + 32;
				if (!track.width && at + 4 <= box.end) {
					const width = bytes.readUInt16BE(at);
					const height = bytes.readUInt16BE(at + 2);
					if (width > 0 && height > 0) {
						track.width = width;
						track.height = height;
					}
				}
			}
		}
	};

	walk(0, bytes.length);
	return found ? facts : undefined;
}
