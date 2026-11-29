// Which addresses the server may fetch for a customer: public web addresses only. A capture (and
// any other reader that opens a customer's address) must never reach this machine, its private
// network or the cloud metadata service, whether by the start address, a redirect, a sub-resource,
// a link the page names or a DNS name that points inward. One check, used everywhere.
import { BlockList, isIP } from 'node:net';
import { lookup } from 'node:dns/promises';

/** Ranges that are never a public web server. */
const blocked = new BlockList();
for (const [net, bits] of [
	['0.0.0.0', 8], // "this network", the unspecified address
	['10.0.0.0', 8],
	['100.64.0.0', 10], // carrier-grade NAT
	['127.0.0.0', 8],
	['169.254.0.0', 16], // link-local, cloud metadata
	['172.16.0.0', 12],
	['192.0.0.0', 24],
	['192.0.2.0', 24],
	['192.88.99.0', 24],
	['192.168.0.0', 16],
	['198.18.0.0', 15],
	['198.51.100.0', 24],
	['203.0.113.0', 24],
	['224.0.0.0', 4], // multicast
	['240.0.0.0', 4] // reserved, broadcast
] as const)
	blocked.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
	['::', 128],
	['::1', 128],
	['100::', 64], // discard
	['2001:db8::', 32], // documentation
	['fc00::', 7], // unique-local
	['fe80::', 10], // link-local
	['fec0::', 10], // old site-local
	['ff00::', 8] // multicast
] as const)
	blocked.addSubnet(net, bits, 'ipv6');

const LOOPBACK = new BlockList();
LOOPBACK.addSubnet('127.0.0.0', 8, 'ipv4');
LOOPBACK.addAddress('::1', 'ipv6');

/** An IPv4 address carried inside an IPv6 one (mapped `::ffff:a.b.c.d`, NAT64 `64:ff9b::`, 6to4 `2002:`), or null. */
function embeddedV4(ip: string): string | null {
	const v6 = ip.toLowerCase();
	const dotted = v6.match(/^(?:::ffff:|::|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/);
	if (dotted) return dotted[1];
	const hex = v6.match(/^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
	if (hex) {
		const a = parseInt(hex[1], 16), b = parseInt(hex[2], 16);
		return `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`;
	}
	const sixToFour = v6.match(/^2002:([0-9a-f]{1,4}):([0-9a-f]{1,4}):/);
	if (sixToFour) {
		const a = parseInt(sixToFour[1], 16), b = parseInt(sixToFour[2], 16);
		return `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`;
	}
	return null;
}

/** Whether an IP address (v4 or v6) belongs to the public internet. */
export function isPublicIp(ip: string): boolean {
	const bare = ip.replace(/^\[|\]$/g, '').replace(/%.*$/, '');
	const family = isIP(bare);
	if (!family) return false;
	if (family === 6) {
		const v4 = embeddedV4(bare);
		if (v4) return isPublicIp(v4);
		return !blocked.check(bare, 'ipv6');
	}
	return !blocked.check(bare, 'ipv4');
}

/**
 * Loopback addresses tests may open: `CAPTURE_ALLOW_LOCAL=1` allows every port on 127.0.0.1 and
 * ::1, `CAPTURE_ALLOW_LOCAL=4173,4174` only those ports. Off unless set; never set it in production.
 * Read on every call, so a test can set it after import. Private ranges other than loopback stay closed.
 */
function localAllowed(ip: string, port: string): boolean {
	const setting = process.env.CAPTURE_ALLOW_LOCAL?.trim();
	if (!setting || setting === '0') return false;
	const bare = ip.replace(/^\[|\]$/g, '');
	const v4 = isIP(bare) === 6 ? embeddedV4(bare) : null;
	const loop = v4 ? LOOPBACK.check(v4, 'ipv4') : isIP(bare) === 4 ? LOOPBACK.check(bare, 'ipv4') : bare === '::1';
	if (!loop) return false;
	return setting === '1' || setting.split(',').map((s) => s.trim()).includes(port);
}

/** Host names that only mean something inside a machine or a private network. */
const INWARD = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|home\.arpa|localdomain)$/i;

export type AddressVerdict = { public: true; addresses: string[] } | { public: false; reason: string };

/** Looks a host up; split out so tests can stand in for DNS. */
export let resolveHost = async (host: string): Promise<string[]> => (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);
/** For tests only: replace the DNS lookup (pass nothing to restore it). */
export function setResolver(fn?: (host: string) => Promise<string[]>) {
	resolveHost = fn ?? (async (host) => (await lookup(host, { all: true, verbatim: true })).map((a) => a.address));
}

/**
 * Whether the server may fetch this address for a customer: http or https, and every address its
 * host resolves to is public. The reason, when it may not, is a sentence a customer can act on.
 */
export async function isPublicAddress(address: string | URL): Promise<AddressVerdict> {
	let url: URL;
	try {
		url = typeof address === 'string' ? new URL(address) : address;
	} catch {
		return { public: false, reason: 'This is not a web address.' };
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return { public: false, reason: `Only web addresses (http or https) can be opened, not ${url.protocol.replace(':', '')} addresses.` };
	if (url.username || url.password) return { public: false, reason: 'Addresses with a user name or password in them are not opened.' };
	const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
	const port = url.port || (url.protocol === 'https:' ? '443' : '80');
	const inward = `${url.host} is an address on a private network or on this server, which a capture does not open. Give the public address of the website.`;
	if (isIP(host)) return isPublicIp(host) || localAllowed(host, port) ? { public: true, addresses: [host] } : { public: false, reason: inward };
	if (INWARD.test(host) || !host.includes('.')) {
		if (/^localhost$/i.test(host) && localAllowed('127.0.0.1', port)) return { public: true, addresses: ['127.0.0.1'] };
		return { public: false, reason: inward };
	}
	let addresses: string[];
	try {
		addresses = await resolveHost(host);
	} catch {
		return { public: false, reason: `The address ${url.host} could not be found; check its spelling.` };
	}
	if (!addresses.length) return { public: false, reason: `The address ${url.host} could not be found; check its spelling.` };
	if (addresses.some((a) => !isPublicIp(a) && !localAllowed(a, port))) return { public: false, reason: inward };
	return { public: true, addresses };
}

/**
 * The same check, remembered per host for one capture (a page asks for the same hosts hundreds of
 * times). The verdict is kept for a minute; the browser's answer is checked again afterwards
 * (`isPublicIp` on the address it connected to), which catches a name that changes its answer.
 */
export function addressGuard(ttlMs = 60_000) {
	const memo = new Map<string, { at: number; verdict: Promise<AddressVerdict> }>();
	return (address: string | URL): Promise<AddressVerdict> => {
		let url: URL;
		try {
			url = typeof address === 'string' ? new URL(address) : address;
		} catch {
			return Promise.resolve({ public: false, reason: 'This is not a web address.' });
		}
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return isPublicAddress(url);
		const key = `${url.protocol}//${url.host}`;
		const hit = memo.get(key);
		if (hit && Date.now() - hit.at < ttlMs) return hit.verdict;
		const verdict = isPublicAddress(url);
		memo.set(key, { at: Date.now(), verdict });
		return verdict;
	};
}

/** Whether the address a browser actually connected to may be used (public, or loopback a test allows). */
export function connectedPublic(ip: string, port: number | string): boolean {
	return isPublicIp(ip) || localAllowed(ip, String(port));
}
