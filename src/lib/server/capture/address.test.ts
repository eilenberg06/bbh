// The check that keeps captures (and other readers of customers' addresses) on the public web.
import { afterEach, describe, expect, it } from 'vitest';
import { addressGuard, isPublicAddress, isPublicIp, setResolver } from './address.ts';

afterEach(() => {
	setResolver();
	delete process.env.CAPTURE_ALLOW_LOCAL;
});

describe('isPublicIp', () => {
	it('refuses loopback, private, link-local, CGNAT, unique-local and the unspecified address', () => {
		for (const ip of ['127.0.0.1', '127.8.9.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::', '::1', 'fe80::1', 'fd00::1', 'fc12::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::127.0.0.1', '::7f00:1', '::a9fe:a9fe', '64:ff9b::a9fe:a9fe', '2002:7f00:1::1', '[::1]', 'not-an-ip'])
			expect(isPublicIp(ip), ip).toBe(false);
	});
	it('lets public addresses through', () => {
		for (const ip of ['8.8.8.8', '1.1.1.1', '172.66.154.162', '172.32.0.1', '100.128.0.1', '2606:4700::6810:1', '::ffff:8.8.8.8']) expect(isPublicIp(ip), ip).toBe(true);
	});
});

describe('isPublicAddress', () => {
	it('refuses other schemes and credentials in the address', async () => {
		for (const a of ['file:///etc/passwd', 'ftp://example.com/', 'data:text/html,hi', 'javascript:alert(1)', 'gopher://x']) expect((await isPublicAddress(a)).public, a).toBe(false);
		expect(await isPublicAddress('https://user:pw@example.com/')).toMatchObject({ public: false });
		expect(await isPublicAddress('not a url')).toMatchObject({ public: false, reason: 'This is not a web address.' });
	});

	it('refuses the metadata address, loopback literals and inward names with a sentence to act on', async () => {
		const meta = await isPublicAddress('http://169.254.169.254/latest/meta-data/');
		expect(meta).toMatchObject({ public: false });
		if (!meta.public) expect(meta.reason).toMatch(/private network or on this server.*public address/);
		for (const a of ['http://[::127.0.0.1]:3000/', 'http://[::7f00:1]:3000/', 'http://127.0.0.1:3000/', 'http://[::1]/', 'http://localhost:5173/', 'http://app.localhost/', 'http://metadata.google.internal/', 'http://printer.local/', 'http://intranet/', 'http://0/', 'http://2130706433/', 'http://0x7f.1/'])
			expect((await isPublicAddress(a)).public, a).toBe(false);
	});

	it('refuses a name when any address it resolves to is private', async () => {
		setResolver(async (host) => (host === 'sneaky.example' ? ['93.184.216.34', '127.0.0.1'] : host === 'meta.example' ? ['169.254.169.254'] : ['93.184.216.34']));
		expect((await isPublicAddress('https://sneaky.example/')).public).toBe(false);
		expect((await isPublicAddress('https://meta.example/')).public).toBe(false);
		expect(await isPublicAddress('https://fine.example/')).toEqual({ public: true, addresses: ['93.184.216.34'] });
	});

	it('says so when a name does not resolve', async () => {
		setResolver(async () => {
			throw Object.assign(new Error('nope'), { code: 'ENOTFOUND' });
		});
		expect(await isPublicAddress('https://no-such-site.example/')).toEqual({ public: false, reason: 'The address no-such-site.example could not be found; check its spelling.' });
	});

	it('opens loopback only when tests turn it on, and then only on the ports named', async () => {
		expect((await isPublicAddress('http://127.0.0.1:4173/')).public).toBe(false);
		process.env.CAPTURE_ALLOW_LOCAL = '4173';
		expect((await isPublicAddress('http://127.0.0.1:4173/')).public).toBe(true);
		expect((await isPublicAddress('http://localhost:4173/')).public).toBe(true);
		expect((await isPublicAddress('http://127.0.0.1:4174/')).public).toBe(false);
		expect((await isPublicAddress('http://192.168.1.1:4173/')).public).toBe(false);
		// "1" (what the test scripts set) opens only the capture's own addresses on loopback.
		process.env.CAPTURE_ALLOW_LOCAL = '1';
		const own = ['http://127.0.0.1:9999/', 'http://127.0.0.1:9999/brand.html'];
		expect((await isPublicAddress('http://127.0.0.1:9999/logo.svg', own)).public).toBe(true);
		expect((await isPublicAddress('http://127.0.0.1:9998/', own)).public).toBe(false);
		expect((await isPublicAddress('http://127.0.0.1:9999/')).public).toBe(false);
		expect((await isPublicAddress('http://10.0.0.1/', own)).public).toBe(false);
		expect((await isPublicAddress('http://169.254.169.254/', own)).public).toBe(false);
	});

	it('remembers a verdict per host in a guard, without mixing schemes', async () => {
		let lookups = 0;
		setResolver(async () => (lookups++, ['93.184.216.34']));
		const guard = addressGuard();
		await guard('https://a.example/1');
		await guard('https://a.example/2');
		expect(lookups).toBe(1);
		expect((await guard('file:///etc/passwd')).public).toBe(false);
	});
});
