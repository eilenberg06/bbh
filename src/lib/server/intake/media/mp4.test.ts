// Tests for reading an MP4 or MOV file's length, size and codec from its boxes, on files built here.
import { describe, expect, it } from 'vitest';
import { codecName, isMovie, movieFacts } from './mp4.ts';

const box = (type: string, ...parts: Buffer[]) => {
	const body = Buffer.concat(parts);
	const head = Buffer.alloc(8);
	head.writeUInt32BE(body.length + 8, 0);
	head.write(type, 4, 'latin1');
	return Buffer.concat([head, body]);
};

const mvhd = (scale: number, length: number) => {
	const body = Buffer.alloc(100);
	body.writeUInt32BE(scale, 12);
	body.writeUInt32BE(length, 16);
	return box('mvhd', body);
};

const tkhd = (width: number, height: number) => {
	const body = Buffer.alloc(84);
	body.writeUInt32BE(width * 65536, 76);
	body.writeUInt32BE(height * 65536, 80);
	return box('tkhd', body);
};

const hdlr = (handler: string) => {
	const body = Buffer.alloc(24);
	body.write(handler, 8, 'latin1');
	return box('hdlr', body);
};

const stsd = (codec: string) => {
	const body = Buffer.alloc(8 + 86);
	body.writeUInt32BE(1, 4);
	body.writeUInt32BE(86, 8);
	body.write(codec, 12, 'latin1');
	return box('stsd', body);
};

// Like QuickTime, a second handler (the data handler) sits in `minf`.
const track = (handler: string, codec: string, width = 0, height = 0) =>
	box('trak', tkhd(width, height), box('mdia', hdlr(handler), box('minf', hdlr('alis'), box('stbl', stsd(codec)))));

const ftyp = box('ftyp', Buffer.from('isom\0\0\0\0isomavc1', 'latin1'));

describe('movieFacts', () => {
	it('reads length, size and codec of an H.264 film with sound', () => {
		const file = Buffer.concat([ftyp, box('mdat', Buffer.alloc(64)), box('moov', mvhd(1000, 42_500), track('soun', 'mp4a'), track('vide', 'avc1', 1920, 1080))]);
		expect(isMovie(file)).toBe(true);
		expect(movieFacts(file)).toEqual({ seconds: 42.5, width: 1920, height: 1080, codec: 'avc1', hasVideo: true, hasAudio: true });
		expect(codecName('avc1')).toBe('H.264');
		expect(codecName('hvc1')).toBe('H.265/HEVC');
	});

	it('says when there is no picture', () => {
		const file = Buffer.concat([ftyp, box('moov', mvhd(600, 1200), track('soun', 'mp4a'))]);
		expect(movieFacts(file)).toMatchObject({ hasVideo: false, hasAudio: true, seconds: 2 });
	});

	it('does not take a WebM or a cut-off file for a film it can read', () => {
		expect(movieFacts(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeUndefined();
		const cut = Buffer.concat([ftyp, box('moov', mvhd(1000, 5000), track('vide', 'avc1', 640, 360))]).subarray(0, 60);
		expect(movieFacts(cut)).toBeUndefined();
	});
});
