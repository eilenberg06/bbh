// Signing off and accepting are the person's acts: who did them is recorded, the studio's agent is
// refused, an MCP client needs the person's confirmation, and findings that only restate an open
// step cannot be accepted. Runs the real tools on a copy of the fresh fixture.
import { cpSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Finding } from '#lib/audit.ts';
import type { Draft } from '#lib/brand.ts';
import { gateStates } from '#lib/gates.ts';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', async (original) => {
	const real = (await original()) as Record<string, unknown>;
	return { ...real, GEMINI_API_KEY: undefined, ANTHROPIC_API_KEY: undefined, get DATA_DIR() { return data.dir; } };
});
data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-signoff-'));

const { inBrand } = await import('#lib/server/brands/test-support.ts');
const { acceptFinding, findingText, gateNeeds, gatesText, publishBrand, refusesAccept, reopenFinding, standing } = await import('./apply.ts');

let n = 0;
function brand(): string {
	const dir = path.join(data.dir, `brand-${n++}`);
	cpSync('fixtures/fresh', dir, { recursive: true });
	return dir;
}
// The stored draft, with the fields kept beside the typed ones (published.signed, acceptedBy).
const draftOf = (dir: string) => JSON.parse(readFileSync(path.join(dir, 'draft.json'), 'utf8')) as Draft & { published?: { signed?: Record<string, unknown> }; acceptedBy: Record<string, unknown> };

describe('who signs off', () => {
	it('refuses the studio agent and an MCP client without the confirmation, and changes nothing', async () => {
		const dir = brand();
		await inBrand(dir, async () => {
			await expect(publishBrand('http://x', { by: 'assistant' })).rejects.toThrow(/Only the person can sign off/);
			await expect(publishBrand('http://x', { by: 'mcp' })).rejects.toThrow(/not confirmed/);
		});
		expect(draftOf(dir).published).toBeUndefined();
	});

	it('records the account of a click in the studio, and get_gates says it', async () => {
		const dir = brand();
		const reply = await inBrand(dir, () => publishBrand('http://x', { by: 'person', account: 'mara@lumen.example' }));
		expect(reply.isError).toBe(false);
		expect(reply.text).toContain('signed off in the studio by mara@lumen.example');
		expect(draftOf(dir).published?.signed).toMatchObject({ by: 'person', account: 'mara@lumen.example' });
		const gates = await inBrand(dir, async () => gatesText(await standing()));
		expect(gates).toContain('in the studio by mara@lumen.example: the design system is released');
	});

	it('does not call a brand "ready" with findings open: it counts them as the person\'s to see', async () => {
		const dir = brand();
		// Halde has two findings worth fixing and one remark, none blocking.
		const gates = await inBrand(dir, async () => gatesText(await standing()));
		expect(gates).toContain('Nothing blocks the sign-off any more, but 2 findings worth fixing and 1 remark are still open');
		expect(gates).not.toContain('Everything is ready');
		const reply = await inBrand(dir, () => publishBrand('http://x', { by: 'person', account: 'a@b.example' }));
		expect(reply.text).toContain('3 findings that block nothing stay open as the person chose');
	});

	it('never signs off over MCP, confirmed or not: it gives the address where the person does it, and the act endpoint as the person signs off', async () => {
		const { callTool } = await import('../call.ts');
		const dir = brand();
		for (const confirmed of [false, true]) {
			const refused = await inBrand(dir, () => callTool('publish_brand', {}, 'http://x', { by: 'mcp', confirmed }));
			expect(refused).toMatchObject({ isError: true, text: expect.stringContaining('They do it themselves at http://x/b/test/studio?view=finish.') });
			expect(draftOf(dir).published).toBeUndefined();
		}
		const clicked = await inBrand(dir, () => callTool('publish_brand', {}, 'http://x', { by: 'person', account: 'lena@halde.example' }));
		expect(clicked.isError).toBe(false);
		expect(draftOf(dir).published?.signed).toMatchObject({ by: 'person', account: 'lena@halde.example' });
	});

	// Proves the whole chain once the MCP server passes `by: 'mcp'` and `confirmed` into the tool
	// context (h-mcp's confirmation helper) and the studio passes `by: 'assistant'` for its agent
	// (h-studio-talk). Until then `callTool` passes only the origin, so a call says nobody and is let through.
	it('refuses publish_brand through callTool unless a person is behind it', async () => {
		const { callTool } = await import('../call.ts');
		const dir = brand();
		const result = await inBrand(dir, () => callTool('publish_brand', {}, 'http://x'));
		expect(result.isError).toBe(true);
		expect(draftOf(dir).published).toBeUndefined();
	});
});

describe('accepting', () => {
	it('records who accepted and forgets it on reopening', async () => {
		const dir = brand();
		await inBrand(dir, async () => {
			await expect(acceptFinding('logo-colors', { by: 'assistant' })).rejects.toThrow(/Only the person/);
			await acceptFinding('logo-colors', { by: 'person', account: 'jonas@lumen.example' });
		});
		expect(draftOf(dir).acceptedBy['logo-colors']).toMatchObject({ by: 'person', account: 'jonas@lumen.example' });
		await inBrand(dir, () => reopenFinding('logo-colors'));
		expect(draftOf(dir).acceptedBy['logo-colors']).toBeUndefined();
		expect(draftOf(dir).accepted).toEqual([]);
	});

	it('refuses a finding that only restates an open step, and a logo that does not open', async () => {
		const dir = brand();
		const draft = draftOf(dir);
		delete draft.chosen.imagery;
		const { writeFileSync } = await import('node:fs');
		writeFileSync(path.join(dir, 'draft.json'), JSON.stringify(draft));
		await inBrand(dir, async () => {
			await expect(acceptFinding('step-open:imagery')).rejects.toThrow(/a step still to be done/);
		});
		const broken = { id: 'logo-vector:broken', rule: 'logo-vector' } as Finding;
		expect(refusesAccept(broken)).toMatch(/no logo to show/);
		expect(refusesAccept({ id: 'logo-colors', rule: 'logo-colors' } as Finding)).toBeUndefined();
	});
});

describe('what the gates say about open steps', () => {
	const stale: Finding = {
		id: 'step-stale:voice',
		rule: 'step-open',
		area: 'voice',
		kind: 'unclear',
		severity: 'should',
		title: 'The voice was decided before an earlier step changed',
		detail: '',
		fix: 'keep'
	};

	it('says a step marked for a second look holds its gate, and names it once', () => {
		const draft = JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
		draft.stale = ['voice'];
		const states = gateStates(draft, [stale], []);
		const voice = states.find((state) => state.gate.id === 'voice')!;
		expect(gateNeeds(voice, [stale])).toEqual(['worth a second look after an earlier change: voice']);
		expect(findingText(stale)).not.toContain('does not block');
	});
});
