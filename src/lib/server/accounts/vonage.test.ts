// The Vonage Verify client against a stand-in of the API: start, right and wrong codes, too many
// wrong ones, a request that ran out, throttling, other credentials, and the service being down.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startStandIn, type StandIn } from './verify-standin.ts';
import { verifyClient, type VerifySettings } from './vonage.ts';

let standIn: StandIn;
let settings: VerifySettings;
beforeAll(async () => {
	standIn = await startStandIn();
	settings = { apiKey: 'test-key', apiSecret: 'test-secret', baseUrl: standIn.url, channel: 'sms' };
});
afterAll(() => standIn.close());

let number = 1000;
const phone = () => `+49170123${number++}`;

describe('Vonage Verify client', () => {
	it('sends a code by SMS, without the plus sign, and accepts the right code', async () => {
		const client = verifyClient(settings);
		const to = phone();
		const started = await client.start(to);
		expect(started.ok).toBe(true);
		const request = standIn.sent.at(-1)!;
		expect(request).toMatchObject({ to: to.slice(1), channel: 'sms' });
		expect(await client.check(started.ok ? started.requestId : '', '123456')).toEqual({ ok: true });
		// Used up: a second check finds nothing.
		expect(await client.check(request.id, '123456')).toEqual({ ok: false, outcome: 'expired' });
	});

	it('says wrong for a wrong code, and expired after three', async () => {
		const client = verifyClient(settings);
		const started = await client.start(phone());
		const id = started.ok ? started.requestId : '';
		expect(await client.check(id, '000000')).toEqual({ ok: false, outcome: 'wrong' });
		expect(await client.check(id, '000001')).toEqual({ ok: false, outcome: 'wrong' });
		expect(await client.check(id, '000002')).toEqual({ ok: false, outcome: 'expired' });
		expect(await client.check(id, '123456')).toEqual({ ok: false, outcome: 'expired' });
	});

	it('says expired once the request has run out of time', async () => {
		const client = verifyClient(settings);
		const started = await client.start(phone());
		standIn.set({ expire: true });
		expect(await client.check(started.ok ? started.requestId : '', '123456')).toEqual({ ok: false, outcome: 'expired' });
	});

	it('names a second request to the same number while one runs', async () => {
		const client = verifyClient(settings);
		const to = phone();
		const first = await client.start(to);
		expect(await client.start(to)).toMatchObject({ ok: false, trouble: 'concurrent' });
		// Cancelling the first lets a new one through.
		expect(await client.cancel(first.ok ? first.requestId : '')).toBe(true);
		expect((await client.start(to)).ok).toBe(true);
	});

	it('names throttling on start and on check', async () => {
		const client = verifyClient(settings);
		const started = await client.start(phone());
		standIn.set({ throttle: true });
		try {
			expect(await client.start(phone())).toMatchObject({ ok: false, trouble: 'throttled', detail: 'Please wait, then retry your request' });
			expect(await client.check(started.ok ? started.requestId : '', '123456')).toMatchObject({ ok: false, outcome: 'trouble', trouble: 'throttled' });
		} finally {
			standIn.set({ throttle: false });
		}
	});

	it('names credentials it refuses', async () => {
		const client = verifyClient({ ...settings, apiSecret: 'wrong' });
		expect(await client.start(phone())).toMatchObject({ ok: false, trouble: 'credentials' });
	});

	it('says down when the service cannot be reached or fails', async () => {
		const closed = await startStandIn();
		await closed.close();
		const client = verifyClient({ ...settings, baseUrl: closed.url });
		expect(await client.start(phone())).toMatchObject({ ok: false, trouble: 'down' });
		expect(await client.check('some-id', '123456')).toMatchObject({ ok: false, outcome: 'trouble', trouble: 'down' });
		expect(await client.cancel('some-id')).toBe(false);

		const failing = verifyClient(settings, async () => new Response('<html>Bad gateway</html>', { status: 502 }));
		expect(await failing.start(phone())).toMatchObject({ ok: false, trouble: 'down' });
	});

	it('sends the right workflow for WhatsApp and email, and authenticates with key and secret', async () => {
		const seen: { url: string; init: RequestInit }[] = [];
		const fake = async (url: string | URL | Request, init?: RequestInit) => {
			seen.push({ url: String(url), init: init! });
			return Response.json({ request_id: 'r1' }, { status: 202 });
		};
		await verifyClient({ ...settings, channel: 'whatsapp', whatsappFrom: '447700900000' }, fake as typeof fetch).start('+49 170 1234567');
		await verifyClient({ ...settings, channel: 'email' }, fake as typeof fetch).start('ada@example.com');
		const bodies = seen.map((entry) => JSON.parse(String(entry.init.body)));
		expect(bodies[0].workflow).toEqual([{ channel: 'whatsapp', to: '491701234567', from: '447700900000' }]);
		expect(bodies[1].workflow).toEqual([{ channel: 'email', to: 'ada@example.com' }]);
		expect(bodies[0]).toMatchObject({ brand: 'Brand studio', code_length: 6 });
		expect((seen[0].init.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from('test-key:test-secret').toString('base64')}`);
		expect(seen[0].url).toBe(standIn.url);
	});
});
