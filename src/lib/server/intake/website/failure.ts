/**
 * A browser's or a capture's error said as one plain sentence part, without Playwright's or the
 * network's own words ("page.goto: net::ERR_UNSAFE_PORT", "Timeout 30000ms exceeded."), which
 * mean nothing to the person and were shown raw before.
 */
import { CUT_OFF, CUT_OFF_ADVICE, CUT_OFF_REASON } from '../../capture/start.ts';

const KNOWN: [RegExp, string][] = [
	[/ERR_NAME_NOT_RESOLVED|ENOTFOUND|EAI_AGAIN/, 'the address could not be found; check its spelling'],
	[/ERR_CONNECTION_REFUSED|ECONNREFUSED/, 'nothing answered at that address'],
	[CUT_OFF, `${CUT_OFF_REASON}. ${CUT_OFF_ADVICE}`],
	[/ERR_CERT|ERR_SSL|certificate/i, 'the certificate of the site is not valid'],
	[/ERR_UNSAFE_PORT/, 'the browser does not open addresses on that port'],
	[/ERR_TUNNEL_CONNECTION_FAILED|ERR_BLOCKED_BY_CLIENT|ERR_PROXY/, 'the address is not one this server opens'],
	[/ERR_INTERNET_DISCONNECTED|ERR_NETWORK|ERR_ADDRESS_UNREACHABLE/, 'this server could not reach the internet'],
	[/Timeout \d+ms exceeded|ERR_TIMED_OUT|ETIMEDOUT|timed out/i, 'the site did not answer in time'],
	[/ERR_TOO_MANY_REDIRECTS/, 'the site sends visitors round in circles'],
	[/ERR_ABORTED/, 'the page stopped loading before it was done'],
	[/HTTP (4\d\d)|status (4\d\d)/, 'the site answered that the page does not exist or may not be read'],
	[/HTTP (5\d\d)|status (5\d\d)/, 'the site had an error of its own']
];

/** Looks like something from a browser or a network library, not a sentence for a person. */
const TECHNICAL = /net::|page\.\w+:|browserContext|Call log|ERR_[A-Z_]+|\bE[A-Z]{4,}\b|Timeout \d+ms|=====/;

/** The reason, plainly; `fallback` when the message is technical and not one of the known kinds. */
export function plainReason(message = '', fallback = 'it could not be read'): string {
	const hit = KNOWN.find(([pattern]) => pattern.test(message));
	if (hit) return hit[1];
	const first = message.split('\n')[0].trim();
	return !first || TECHNICAL.test(first) ? fallback : first.replace(/\.$/, '');
}
