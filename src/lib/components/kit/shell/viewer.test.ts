// Who reads the kit, and what the public is not shown: the viewer from the layout data, and a kit
// component rendered for the public and for the team under a brand's prefix.
import { describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import { readFileSync } from 'node:fs';
import type { Draft } from '#lib/brand.ts';
import { lookOf } from '#lib/theme.ts';
import { VIEWER_KEY, isTeam, viewerOf, type Viewer } from './viewer.ts';

vi.mock('$app/state', () => ({ page: { url: new URL('http://brand.test/b/halde/kit/voice') } }));

const { default: Missing } = await import('#lib/components/kit/words/Missing.svelte');
const { default: Preview } = await import('./Preview.svelte');

const as = (viewer: Viewer) => new Map([[VIEWER_KEY, () => viewer]]);

describe('viewerOf', () => {
	it('takes the viewer from the data, and counts data without one as a member', () => {
		expect(viewerOf({ viewer: 'public' })).toBe('public');
		expect(viewerOf({ viewer: 'admin' })).toBe('admin');
		expect(viewerOf({})).toBe('member');
		expect(viewerOf({ viewer: 'someone' })).toBe('member');
		expect(isTeam('public')).toBe(false);
		expect(isTeam('member')).toBe(true);
	});
});

describe('a kit page for the public', () => {
	it('names what is missing but links to the studio only for the team', () => {
		const props = { title: 'The voice is not decided yet.', view: 'voice' as const, tool: 'propose_voice' };
		const team = render(Missing, { props, context: as('member') }).body;
		expect(team).toContain('href="/b/halde/studio?view=voice"');
		const open = render(Missing, { props, context: as('public') }).body;
		expect(open).toContain('The voice is not decided yet.');
		expect(open).not.toContain('studio');
		expect(open).not.toContain('propose_voice');
	});

	it('links to the studio for a component outside the kit, where there is no viewer', () => {
		expect(render(Missing, { props: { title: 'x', view: 'start' as const } }).body).toContain('href="/b/halde/start"');
	});

	it('never shows an MCP address in the overview card for Build with AI', () => {
		const page = { id: 'ai', path: '/kit/ai', title: 'Build with AI', group: 'Build', what: '' } as const;
		const draft = JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
		const look = lookOf(draft);
		const body = render(Preview, { props: { page, draft, look, logo: null, exports: [], pictures: [] } }).body;
		expect(body).not.toContain('/mcp');
		expect(body).toContain('halde · the build address');
	});
});
