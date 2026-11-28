// The access order of a request to a brand, step by step.
import { describe, expect, it } from 'vitest';
import type { User } from '#lib/server/accounts/guard.ts';
import { decideAccess, type AccessQuestion } from './access.ts';

const person: User = { id: 'acc-1', email: 'ana@example.com', admin: false };
const admin: User = { id: 'acc-9', email: 'team@example.com', admin: true };

function ask(more: Partial<AccessQuestion>): AccessQuestion {
	return {
		method: 'GET',
		routeId: '/studio',
		pathname: '/b/halde/studio',
		user: null,
		isMember: async () => false,
		isPublished: async () => false,
		...more
	};
}

describe('decideAccess', () => {
	it('1. lets a sub-request of the same brand keep its access, whoever it is', async () => {
		expect(await decideAccess(ask({ inherited: 'member' }))).toEqual({ access: 'member' });
		expect(await decideAccess(ask({ inherited: 'public', routeId: '/brand/standalone' }))).toEqual({ access: 'public' });
	});

	it('3. leaves signed addresses to their route', async () => {
		expect(await decideAccess(ask({ routeId: '/upload/[token]', method: 'POST' }))).toEqual({ access: 'link' });
		expect(await decideAccess(ask({ routeId: '/capture/files/[id]/[...path]' }))).toEqual({ access: 'link' });
	});

	it('4. lets our team and the brand’s people in, everywhere and for every method', async () => {
		expect(await decideAccess(ask({ user: admin }))).toEqual({ access: 'admin' });
		expect(await decideAccess(ask({ user: person, method: 'POST', routeId: '/studio/api/act', isMember: async () => true }))).toEqual({
			access: 'member'
		});
	});

	it('5. shows a published brand to anyone, for reading and on the listed routes only', async () => {
		const published = { isPublished: async () => true };
		expect(await decideAccess(ask({ ...published, routeId: '/kit', pathname: '/b/halde/kit' }))).toEqual({ access: 'public' });
		expect(await decideAccess(ask({ ...published, routeId: '/sources/[id]/[...path]', pathname: '/b/halde/sources/s/hero.jpg' }))).toEqual({
			access: 'public'
		});
		expect(await decideAccess(ask({ ...published, routeId: '/sources/[id]/[...path]', pathname: '/b/halde/sources/s/guide.pdf' }))).toEqual({
			refuse: 'sign-in'
		});
		expect(await decideAccess(ask({ ...published, routeId: '/studio' }))).toEqual({ refuse: 'sign-in' });
		expect(await decideAccess(ask({ ...published, routeId: '/kit', method: 'POST' }))).toEqual({ refuse: 'unauthorized' });
		// A signed-in stranger reads the published kit like anyone else.
		expect(await decideAccess(ask({ ...published, user: person, routeId: '/kit' }))).toEqual({ access: 'public' });
	});

	it('6. sends the anonymous to sign in (401 for a form or script) and tells a stranger nothing', async () => {
		expect(await decideAccess(ask({}))).toEqual({ refuse: 'sign-in' });
		expect(await decideAccess(ask({ method: 'POST', routeId: '/studio/api/act' }))).toEqual({ refuse: 'unauthorized' });
		expect(await decideAccess(ask({ user: person }))).toEqual({ refuse: 'not-found' });
		expect(await decideAccess(ask({ user: person, routeId: '/kit' }))).toEqual({ refuse: 'not-found' });
	});

	it('asks about membership and sign-off only when it has to', async () => {
		let asked = 0;
		const count = async () => (asked++, true);
		await decideAccess(ask({ user: admin, isMember: count, isPublished: count }));
		await decideAccess(ask({ routeId: '/studio', isMember: count, isPublished: count }));
		expect(asked).toBe(0);
	});
});
