import { isPublicAddress as verdictOf, isPublicIp } from '../capture/address.ts';

/**
 * Whether an address a customer gave, or a page they gave named, may be opened by this server,
 * in the shape the readers use. The one check lives in `src/lib/server/capture/address.ts`
 * (`isPublicAddress`, with the reason as a sentence): only public http and https addresses, every
 * address a name resolves to checked, a name that does not resolve refused, private, loopback,
 * link-local, CGNAT and unique-local ranges refused, IPv4 inside IPv6 (mapped, NAT64, 6to4)
 * and numeric hosts unpacked, no credentials in the address. The test switch
 * `CAPTURE_ALLOW_LOCAL` opens loopback for the reading's own address only.
 */

/** True for an IP address of this machine, a private network, link-local or otherwise not public. */
export const isPrivateIp = (address: string): boolean => !isPublicIp(address);

/** True if `url` is a public http or https address. `data:` and `blob:` addresses carry no request and pass. */
export async function isPublicAddress(url: string, local: string[] = []): Promise<boolean> {
	if (/^(data|blob):/i.test(url.trim())) return true;
	return (await verdictOf(url, local)).public;
}

/** The sentence for an address that is refused because it points inward. */
export const privateAddressMessage = (url: string) => {
	let host = url;
	try {
		host = new URL(url).host || url;
	} catch {
		// As it was given.
	}
	return `${host} is not a public web address (it points into a private network or at this server), so it is not opened. Give the public address of the page.`;
};

/**
 * Throws with a message for the person if `url` is not a public http or https address: the
 * inward sentence above, or the check's own sentence for anything else (a name that cannot be
 * found, another scheme). The reading's own address may be opened on loopback in a test run.
 */
export async function checkOpenable(url: string): Promise<void> {
	const verdict = await verdictOf(url, [url]);
	if (verdict.public) return;
	throw new Error(/private network or on this server/.test(verdict.reason) ? privateAddressMessage(url) : verdict.reason);
}
