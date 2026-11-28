// The finding "imagery-pictures" offers generated pictures to a brand from an idea, and never to a
// brand that exists. In this folder because the audit loads every .ts file directly in rules/ as a rule.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { rules } from '../assets.ts';

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
const rule = rules.find((entry) => entry.id === 'imagery-pictures')!;
const check = async (draft: Draft, sources: Source[] = []) =>
	rule.check({ draft, sources, extracts: sources.flatMap((source) => (source.extract ? [{ source, extract: source.extract }] : [])) });

describe('imagery-pictures', () => {
	it('offers to generate three pictures for a fresh brand with its imagery decided', async () => {
		const [finding] = await check(fresh());
		expect(finding.alternatives?.[0]).toMatchObject({ title: 'Generate three pictures in this style', action: { tool: 'generate_pictures', input: { count: 3 } } });
		expect(finding.alternatives?.[1].action).toEqual({ tool: 'get_upload_link', input: { kind: 'image' } });
		expect(finding.fix).toContain('generate_pictures');
	});

	it('does not offer it before the imagery is decided', async () => {
		const draft = fresh();
		draft.options.imagery = [{ label: 'A', title: 'x', reason: 'y', value: draft.chosen.imagery! }];
		delete draft.chosen.imagery;
		const [finding] = await check(draft);
		expect(finding.alternatives).toBeUndefined();
	});

	it('never offers it to a brand that exists, nor to imagery read from material', async () => {
		const [existing] = await check({ ...fresh(), path: 'existing' });
		expect(existing.alternatives).toBeUndefined();
		expect(existing.fix).not.toContain('generate_pictures');
		const captured = fresh();
		captured.origins = { imagery: { from: 'captured', sources: ['website-1'], confidence: 0.9 } };
		const [read] = await check(captured);
		expect(JSON.stringify(read)).not.toContain('generate_pictures');
	});

	it('goes away once a generated picture is read', async () => {
		const picture: Source = {
			id: 'image-1',
			kind: 'image',
			name: 'A worn drill',
			addedAt: '2026-11-28T00:00:00.000Z',
			status: 'read',
			file: { name: 'a-worn-drill.jpg', type: 'image/jpeg', size: 1000, path: 'a-worn-drill.jpg' },
			extract: { summary: 'A photo', notes: [], images: [{ file: 'a-worn-drill.jpg', width: 1264, height: 848 }] },
			generated: { prompt: 'p', model: 'gemini-3-pro-image-preview', at: '2026-11-28T00:00:00.000Z' }
		};
		expect(await check(fresh(), [picture])).toEqual([]);
	});
});
