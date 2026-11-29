// A generated picture in the kit's list: marked as generated, named after its subject, never "uploaded".
import { describe, expect, it } from 'vitest';
import { mediaOf } from './media.ts';

describe('a generated picture', () => {
	it('is marked, named after its subject, and not called an upload', () => {
		const [item] = mediaOf([
			{
				id: 'image-1',
				kind: 'image',
				name: 'A worn hammer drill with its service tag',
				addedAt: '2026-11-28T10:00:00Z',
				status: 'read',
				file: { name: 'a-worn-hammer-drill.jpg', type: 'image/jpeg', size: 10, path: 'a-worn-hammer-drill.jpg' },
				extract: { summary: '', notes: [], images: [{ file: 'a-worn-hammer-drill.jpg', width: 1264, height: 848, where: 'uploaded photo, mid-tone' }] },
				generated: { prompt: 'p', model: 'gemini-3-pro-image-preview', at: '2026-11-28T10:00:00Z' }
			}
		]);
		expect(item).toMatchObject({ generated: true, uploaded: false, title: 'A worn hammer drill with its service tag', width: 1264 });
		expect(item.where).toBeUndefined();
	});

	it('leaves the brand\'s own pictures unmarked', () => {
		const [item] = mediaOf([
			{
				id: 'image-2',
				kind: 'image',
				name: 'oven.png',
				addedAt: '2026-11-28T10:00:00Z',
				status: 'read',
				file: { name: 'oven.png', type: 'image/png', size: 10, path: 'oven.png' }
			}
		]);
		expect(item.generated).toBeUndefined();
		expect(item.uploaded).toBe(true);
	});
});
