import { describe, expect, it } from 'vitest';
import { wantedRange } from './range.ts';

describe('wantedRange', () => {
	it('sends the whole file without a usable header', () => {
		expect(wantedRange(null, 100)).toEqual({ kind: 'whole' });
		expect(wantedRange('bytes=0-9,20-29', 100)).toEqual({ kind: 'whole' });
		expect(wantedRange('items=0-9', 100)).toEqual({ kind: 'whole' });
		expect(wantedRange('bytes=-', 100)).toEqual({ kind: 'whole' });
	});
	it('answers a start and an end, both included', () => {
		expect(wantedRange('bytes=0-9', 100)).toEqual({ kind: 'part', start: 0, end: 9 });
		expect(wantedRange('bytes=90-200', 100)).toEqual({ kind: 'part', start: 90, end: 99 });
	});
	it('answers an open end and a suffix', () => {
		expect(wantedRange('bytes=50-', 100)).toEqual({ kind: 'part', start: 50, end: 99 });
		expect(wantedRange('bytes=-10', 100)).toEqual({ kind: 'part', start: 90, end: 99 });
		expect(wantedRange('bytes=-500', 100)).toEqual({ kind: 'part', start: 0, end: 99 });
	});
	it('says when nothing of the range exists', () => {
		expect(wantedRange('bytes=100-', 100)).toEqual({ kind: 'none' });
		expect(wantedRange('bytes=9-3', 100)).toEqual({ kind: 'none' });
		expect(wantedRange('bytes=-0', 100)).toEqual({ kind: 'none' });
	});
});
