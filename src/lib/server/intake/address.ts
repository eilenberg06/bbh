import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/**
 * Whether an address a customer gave, or a page they gave named, may be opened by this server.
 * The browser that reads it runs inside our network, so an address of this machine or of the
 * private network behind it (`localhost`, `10.x`, `192.168.x`, a cloud's metadata service at
 * `169.254.169.254`, a `file:` path) would let a customer read what nobody outside can, and keep
 * it as a source. Only public http and https addresses pass, and every address a name resolves to
 * is checked.
 *
 * Readers that open a browser go through `guard-proxy.ts`, which uses the same test. The capture has the same check of its own (`src/lib/server/capture/`, by h-capture); the two
 * have the same contract (`isPublicAddress(url)`) and are meant to become one.
 */

/** True for an IP address of this machine, a private network, link-local or otherwise not public. */
export function isPrivateIp(address: string): boolean {
	const ip = address.replace(/^\[|\]$/g, '').toLowerCase();
	if (isIP(ip) === 4) {
		const [a, b] = ip.split('.').map(Number);
		return (
			a === 0 ||
			a === 10 ||
			a === 127 ||
			(a === 100 && b >= 64 && b <= 127) ||
			(a === 169 && b === 254) ||
			(a === 172 && b >= 16 && b <= 31) ||
			(a === 192 && b === 168) ||
			(a === 198 && (b === 18 || b === 19)) ||
			a >= 224
		);
	}
	if (isIP(ip) === 6) {
		if (ip === '::' || ip === '::1') return true;
		const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
		if (mapped) return isPrivateIp(mapped);
		return /^(fc|fd|fe8|fe9|fea|feb|ff|::ffff:)/.test(ip);
	}
	return false;
}

/** Names that are never public. */
const LOCAL_NAMES = /^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.lan|.*\.home\.arpa)$/i;

// Answers kept for a minute: a page loads dozens of pictures from the same few hosts.
const answers = new Map<string, { at: number; open: Promise<boolean> }>();

async function hostIsPublic(host: string): Promise<boolean> {
	const bare = host.replace(/^\[|\]$/g, '');
	if (LOCAL_NAMES.test(bare) || !bare) return false;
	if (isIP(bare)) return !isPrivateIp(bare);
	const kept = answers.get(bare);
	if (kept && Date.now() - kept.at < 60_000) return kept.open;
	const open = lookup(bare, { all: true }).then(
		(found) => found.length > 0 && found.every((entry) => !isPrivateIp(entry.address)),
		// A name that does not resolve leads nowhere private; the browser says it was not found.
		() => true
	);
	answers.set(bare, { at: Date.now(), open });
	if (answers.size > 500) answers.delete(answers.keys().next().value!);
	return open;
}

/** True if `url` is a public http or https address. `data:` and `blob:` addresses carry no request and pass. */
export async function isPublicAddress(url: string): Promise<boolean> {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return false;
	}
	if (parsed.protocol === 'data:' || parsed.protocol === 'blob:') return true;
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
	return hostIsPublic(parsed.hostname);
}

/** The sentence for an address that is refused. */
export const privateAddressMessage = (url: string) => {
	let host = url;
	try {
		host = new URL(url).host || url;
	} catch {
		// As it was given.
	}
	return `${host} is not a public web address (it points into a private network or at this server), so it is not opened. Give the public address of the page.`;
};

/** Throws with a message for the person if `url` is not a public http or https address. */
export async function checkOpenable(url: string): Promise<void> {
	if (!(await isPublicAddress(url))) throw new Error(privateAddressMessage(url));
}
