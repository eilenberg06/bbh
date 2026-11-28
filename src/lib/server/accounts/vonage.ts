/**
 * The second factor for admins: Vonage Verify v2 (https://developer.vonage.com/en/api/verify.v2),
 * with plain `fetch`. Vonage sends the code and checks it; we only keep the request id.
 *
 *   POST   <base>               start: { brand, workflow: [{ channel, to }] } -> 202 { request_id }
 *   POST   <base>/<request_id>  check: { code } -> 200 { status: "completed" }
 *   DELETE <base>/<request_id>  cancel -> 204
 *
 * Authentication is HTTP Basic with the API key and secret. Errors come as RFC 7807 problem JSON
 * (`type`, `title`, `detail`, `instance`). By the API's own description: 400 a wrong code; 410 too
 * many wrong codes, the request is over; 404 no such request (also once it has run out of time);
 * 409 a verification to that number is already running (start) or the request takes no code
 * (check); 429 throttled; 401 bad credentials; 402 out of credit; 422 bad parameters.
 */

import type { Channel } from './config.ts';

export type VerifySettings = {
	apiKey: string;
	apiSecret: string;
	baseUrl: string;
	channel: Channel;
	/** The WhatsApp sender number (digits only), required by Vonage for that channel. */
	whatsappFrom?: string;
	/** Shown in the message: "Your <brand> code is ...". At most 18 characters. */
	brand?: string;
	/** Seconds the code stays valid (Vonage allows 60 to 900 on most plans). */
	timeout?: number;
};

/** Why a call did not go through, in a few words the page turns into a sentence. */
export type VerifyTrouble = 'throttled' | 'concurrent' | 'down' | 'credentials' | 'credit' | 'rejected';

export type StartResult = { ok: true; requestId: string } | { ok: false; trouble: VerifyTrouble; detail?: string };
export type CheckResult =
	| { ok: true }
	| { ok: false; outcome: 'wrong' | 'expired' | 'used' }
	| { ok: false; outcome: 'trouble'; trouble: VerifyTrouble; detail?: string };

export const CODE_LENGTH = 6;
const WAIT_MS = 10_000;

type Fetch = typeof fetch;

export function verifyClient(settings: VerifySettings, fetcher: Fetch = fetch) {
	const auth = `Basic ${Buffer.from(`${settings.apiKey}:${settings.apiSecret}`).toString('base64')}`;

	async function call(method: string, path: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
		const response = await fetcher(`${settings.baseUrl}${path}`, {
			method,
			headers: { authorization: auth, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
			body: body ? JSON.stringify(body) : undefined,
			signal: AbortSignal.timeout(WAIT_MS)
		});
		const text = await response.text();
		let json: Record<string, unknown> = {};
		try {
			const parsed: unknown = text ? JSON.parse(text) : {};
			if (parsed && typeof parsed === 'object') json = parsed as Record<string, unknown>;
		} catch {
			// A proxy's HTML error page, say: the status alone decides.
		}
		return { status: response.status, json };
	}

	const detailOf = (json: Record<string, unknown>) =>
		typeof json.detail === 'string' ? json.detail : typeof json.title === 'string' ? json.title : undefined;

	function trouble(status: number): VerifyTrouble {
		if (status === 429) return 'throttled';
		if (status === 409) return 'concurrent';
		if (status === 401 || status === 403) return 'credentials';
		if (status === 402) return 'credit';
		if (status >= 500) return 'down';
		return 'rejected';
	}

	function step(to: string) {
		if (settings.channel === 'email') return { channel: 'email', to };
		const number = to.replace(/[^\d]/g, '');
		if (settings.channel === 'whatsapp') return { channel: 'whatsapp', to: number, from: settings.whatsappFrom };
		return { channel: 'sms', to: number };
	}

	return {
		/** Sends a code to `to`: a phone number (+491701234567) for sms and whatsapp, an address for email. */
		async start(to: string): Promise<StartResult> {
			try {
				const { status, json } = await call('POST', '', {
					brand: (settings.brand ?? 'Brand studio').slice(0, 18),
					code_length: CODE_LENGTH,
					channel_timeout: settings.timeout ?? 300,
					workflow: [step(to)]
				});
				if ((status === 200 || status === 202) && typeof json.request_id === 'string') return { ok: true, requestId: json.request_id };
				if (status === 200 || status === 202) return { ok: false, trouble: 'down', detail: 'The answer had no request id.' };
				return { ok: false, trouble: trouble(status), detail: detailOf(json) };
			} catch (e) {
				return { ok: false, trouble: 'down', detail: (e as Error).message };
			}
		},

		async check(requestId: string, code: string): Promise<CheckResult> {
			try {
				const { status, json } = await call('POST', `/${encodeURIComponent(requestId)}`, { code });
				if (status === 200) return json.status === 'completed' || json.status === undefined ? { ok: true } : { ok: false, outcome: 'wrong' };
				if (status === 400) return { ok: false, outcome: 'wrong' };
				if (status === 404 || status === 410) return { ok: false, outcome: 'expired' };
				if (status === 409) return { ok: false, outcome: 'used' };
				return { ok: false, outcome: 'trouble', trouble: trouble(status), detail: detailOf(json) };
			} catch (e) {
				return { ok: false, outcome: 'trouble', trouble: 'down', detail: (e as Error).message };
			}
		},

		/** Stops a request, so a new code can be sent at once. Vonage only allows it after 30 seconds; failure is fine. */
		async cancel(requestId: string): Promise<boolean> {
			try {
				return (await call('DELETE', `/${encodeURIComponent(requestId)}`)).status === 204;
			} catch {
				return false;
			}
		}
	};
}

export type VerifyClient = ReturnType<typeof verifyClient>;
