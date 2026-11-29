// The studio's change stream ends once the person listening is no longer a member of the brand,
// and keeps running for a member and for an admin (who is let in by the admin list).
import { describe, expect, it, vi } from 'vitest';
import { inBrand } from '#lib/server/brands/test-support.ts';

const member = vi.hoisted(() => ({ value: true, listeners: [] as (() => void)[] }));
vi.mock('#lib/server/brands/registry.ts', () => ({ isMemberOf: async () => member.value }));
vi.mock('#lib/server/draft.ts', () => ({
	onDraftChange: (listener: () => void) => {
		member.listeners.push(listener);
		return () => (member.listeners = member.listeners.filter((entry) => entry !== listener));
	}
}));

const { GET } = await import('./+server.ts');
const user = { id: 'u1', email: 'mara@example.test', admin: false };
const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

async function open(access: 'member' | 'admin') {
	const response = (await inBrand('/unused', () => (GET as unknown as () => Response)(), { access, user })) as Response;
	const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
	const heard: string[] = [];
	let ended = false;
	void (async () => {
		for (;;) {
			const { value, done } = await reader.read();
			if (done) return void (ended = true);
			heard.push(value);
		}
	})();
	await tick();
	return { heard, ended: () => ended };
}

const change = async () => {
	for (const listener of member.listeners) listener();
	await tick();
};

describe('the change stream', () => {
	it('tells a member about changes, and ends once they are removed from the brand', async () => {
		member.value = true;
		const stream = await open('member');
		await change();
		expect(stream.heard.join('')).toContain('event: change');
		member.value = false;
		await change();
		expect(stream.ended()).toBe(true);
		expect(member.listeners).toHaveLength(0);
	});

	it('keeps an admin listening whatever the member list says', async () => {
		member.value = false;
		const stream = await open('admin');
		await change();
		expect(stream.heard.join('')).toContain('event: change');
		expect(stream.ended()).toBe(false);
	});
});
