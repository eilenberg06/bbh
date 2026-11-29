// The guard proxy's connection to a checked host: one of the addresses that were checked, the
// next when the first does not answer (a name with an IPv6 address on a network without IPv6).
import http from 'node:http';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { setResolver } from './address.ts';
import { connectOrder, openTo, startGuardProxy } from './proxy.ts';

const proxyEnv = { HTTPS_PROXY: process.env.HTTPS_PROXY, https_proxy: process.env.https_proxy };
afterEach(() => {
	setResolver();
	delete process.env.CAPTURE_ALLOW_LOCAL;
	Object.assign(process.env, Object.fromEntries(Object.entries(proxyEnv).filter(([, value]) => value !== undefined)));
});

/** A server on IPv4 loopback only, so "::1" on its port answers nothing. */
async function v4Only() {
	const server = http.createServer((_req, res) => res.end('here'));
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	return { port: (server.address() as AddressInfo).port, close: () => new Promise((resolve) => server.close(resolve)) };
}

describe('the order addresses are tried in', () => {
	it("keeps the lookup's first choice and takes turns between the families", () => {
		expect(connectOrder(['2606:4700::1', '2606:4700::2', '104.16.0.1', '104.16.0.2'])).toEqual(['2606:4700::1', '104.16.0.1', '2606:4700::2', '104.16.0.2']);
		expect(connectOrder(['104.16.0.1', '104.16.0.2', '2606:4700::1'])).toEqual(['104.16.0.1', '2606:4700::1', '104.16.0.2']);
		expect(connectOrder(['104.16.0.1'])).toEqual(['104.16.0.1']);
		expect(connectOrder([])).toEqual([]);
	});
});

describe('a connection to a checked host', () => {
	it('goes to the next address when the first refuses', async () => {
		const site = await v4Only();
		const socket = await openTo('site.example', site.port, ['::1', '127.0.0.1']);
		expect(socket.remoteAddress).toBe('127.0.0.1');
		socket.destroy();
		await site.close();
	});
	it('does not wait for an address that never answers', async () => {
		const site = await v4Only();
		// A private address nothing routes to stands in for the silent one (or is refused at once: both must pass).
		const started = Date.now();
		const socket = await openTo('site.example', site.port, ['10.255.255.1', '127.0.0.1']);
		expect(socket.remoteAddress).toBe('127.0.0.1');
		expect(Date.now() - started).toBeLessThan(3000);
		socket.destroy();
		await site.close();
	});
	it('fails when none of them answers, and connects to nothing else', async () => {
		const site = await v4Only();
		await site.close();
		await expect(openTo('site.example', site.port, ['::1', '127.0.0.1'])).rejects.toThrow();
	});
});

describe('the guard proxy', () => {
	it('reaches a site whose first address is dead, through a tunnel', async () => {
		delete process.env.HTTPS_PROXY;
		delete process.env.https_proxy;
		const site = await v4Only();
		process.env.CAPTURE_ALLOW_LOCAL = String(site.port);
		setResolver(async () => ['::1', '127.0.0.1']);
		const proxy = await startGuardProxy();
		const answer = await new Promise<string>((resolve, reject) => {
			const client = net.connect(Number(new URL(proxy.server).port), '127.0.0.1', () => client.write(`CONNECT site.example:${site.port} HTTP/1.1\r\nHost: site.example:${site.port}\r\n\r\n`));
			let text = '';
			let asked = false;
			client.on('data', (chunk) => {
				text += chunk.toString('latin1');
				if (!asked && text.includes('\r\n\r\n')) {
					asked = true;
					client.write(`GET / HTTP/1.1\r\nHost: site.example\r\nConnection: close\r\n\r\n`);
				}
			});
			client.on('close', () => resolve(text));
			client.on('error', reject);
		});
		expect(answer).toMatch(/^HTTP\/1\.1 200 Connection Established/);
		expect(answer.endsWith('here')).toBe(true);
		await proxy.close();
		await site.close();
	});
	it('still refuses a name with a private address among its answers', async () => {
		setResolver(async () => ['93.184.216.34', '10.0.0.5']);
		const refused: string[] = [];
		const proxy = await startGuardProxy((address) => void refused.push(address));
		const answer = await new Promise<string>((resolve, reject) => {
			const client = net.connect(Number(new URL(proxy.server).port), '127.0.0.1', () => client.write('CONNECT sneaky.example:443 HTTP/1.1\r\nHost: sneaky.example:443\r\n\r\n'));
			let text = '';
			client.on('data', (chunk) => (text += chunk.toString('latin1')));
			client.on('close', () => resolve(text));
			client.on('error', reject);
		});
		expect(answer).toMatch(/^HTTP\/1\.1 403/);
		expect(refused).toEqual(['https://sneaky.example:443']);
		await proxy.close();
	});
});
