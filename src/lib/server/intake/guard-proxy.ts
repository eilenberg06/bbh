import { startGuardProxy } from '../capture/proxy.ts';

/**
 * The guard proxy for a reader's browser (the social profile reader), in the shape that reader
 * uses. It is the capture's proxy (`src/lib/server/capture/proxy.ts`): every request the browser
 * makes (the page, each hop of a redirect, frames, pictures, scripts) is checked before it leaves,
 * only public addresses are opened, a connection goes to the address that was checked (or on
 * through `HTTPS_PROXY` where the server has one), and bytes and idle time are bounded. A request
 * filter in Playwright cannot do this, as it never sees the hops of a redirect.
 */

export type Guard = {
	/** For `browser.newContext({ proxy })`. Loopback is not bypassed, so it is checked too. */
	proxy: { server: string; bypass: string };
	/** Addresses that were refused, in order. */
	blocked: string[];
	close(): Promise<void>;
};

/**
 * Starts a guard proxy on a free port on 127.0.0.1. Close it when the browser is done. `local`:
 * the reading's own addresses, which the test switch `CAPTURE_ALLOW_LOCAL` may open on loopback.
 */
export async function startGuard(local: string[] = []): Promise<Guard> {
	const blocked: string[] = [];
	const proxy = await startGuardProxy((address) => void blocked.push(address), local);
	return {
		// "<-loopback>" stops Chromium from sending localhost past the proxy, as it does by default.
		proxy: { server: proxy.server, bypass: '<-loopback>' },
		blocked,
		close: proxy.close
	};
}
