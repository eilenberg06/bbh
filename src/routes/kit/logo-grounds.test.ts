// The logo as the kit's frame shows it: its address, and the file that reads on each ground.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { frameLogos, logoAddress } from './logo-grounds.ts';

const mark = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect x="5" y="5" width="90" height="30" rx="6" fill="${fill}"/></svg>`;
const grounds = { light: '#fafaf7', dark: 'oklch(0.14 0.003 246)', brand: '#5e6ad2' };

describe('frameLogos', () => {
	it('shows the logo itself where it reads', () => {
		const files = { 'logo.svg': { address: '/logo.svg', svg: mark('#111111') }, 'logo-on-dark.svg': { address: '/on-dark.svg', svg: mark('#f4f4f4') } };
		expect(frameLogos(files, grounds, true)).toEqual({ light: '/logo.svg', dark: '/on-dark.svg' });
	});

	it('takes the black version for a logo stored white, on a light page', () => {
		const files = { 'logo.svg': { address: '/logo.svg', svg: mark('#ffffff') }, 'logo-mono-black.svg': { address: '/black.svg', svg: mark('#000000') } };
		expect(frameLogos(files, grounds, true)).toEqual({ light: '/black.svg', dark: '/logo.svg' });
	});

	it('prefers a version drawn for the ground over the one-colour one, whatever the pack calls it', () => {
		const files = {
			'logo.svg': { address: '/logo.svg', svg: mark('#ffffff') },
			'logo-mono-black.svg': { address: '/black.svg', svg: mark('#000000') },
			'logo-on-light.svg': { address: '/on-light.svg', svg: mark('#1f2a6b') }
		};
		expect(frameLogos(files, grounds, true).light).toBe('/on-light.svg');
	});

	it('gives nothing where no file reads, so the frame sets the name', () => {
		expect(frameLogos({ 'logo.svg': { address: '/logo.svg', svg: mark('#ffffff') } }, grounds, true).light).toBeNull();
	});
});

describe('logoAddress', () => {
	it('points at the logo export with the first 10 hex digits of the drawing’s SHA-1', () => {
		const svg = '<svg viewBox="0 0 10 10"><circle r="4"/></svg>';
		const sha = createHash('sha1').update(svg).digest('hex').slice(0, 10);
		expect(logoAddress('/b/halde/brand/export/logo.svg', svg)).toBe(`/b/halde/brand/export/logo.svg?v=${sha}`);
	});

	it('changes with the drawing, and stays short however large it is', () => {
		expect(logoAddress('/x', '<svg><rect width="1"/></svg>')).not.toBe(logoAddress('/x', '<svg><rect width="2"/></svg>'));
		expect(logoAddress('/x', `<svg>${'<path d="M0 0L1 1"/>'.repeat(5000)}</svg>`)).toHaveLength('/x?v='.length + 10);
	});
});
