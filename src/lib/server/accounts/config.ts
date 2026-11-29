import * as privateEnv from '$app/env/private';

// Declared in `src/env.ts`. Read through the module object rather than by name: the generated types
// of `$app/env/private` come from whichever checkout last wrote the shared node_modules, and these
// names must type-check before and after they arrive there.
const env = privateEnv as unknown as Record<string, string | undefined>;

/**
 * What the server's configuration says about accounts: who our team is (the admins, across all
 * brands) and how their second factor is sent. An admin's phone number lives here, next to the
 * email, and is never typed in at sign-in: someone who has stolen a password must not be able to
 * send the code somewhere else.
 */

export type Admin = { email: string; phone?: string };
export type AdminList = { admins: Map<string, Admin>; problems: string[] };

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

const EMAIL = /^[^\s@:,]+@[^\s@:,]+\.[^\s@:,]+$/;
export const looksLikeEmail = (email: string) => email.length <= 254 && EMAIL.test(email);

/** E.164 with its plus sign: a country code and up to 15 digits. */
const PHONE = /^\+[1-9]\d{6,14}$/;

/**
 * `ada@example.com:+491701234567, bob@example.com` -> the admins by email. Spaces inside the number
 * are allowed (`+49 170 1234567`). Anything that cannot be read is left out and named in `problems`,
 * so a typo locks that one person out instead of letting the wrong one in.
 */
export function parseAdmins(text: string | undefined): AdminList {
	const admins = new Map<string, Admin>();
	const problems: string[] = [];
	for (const raw of (text ?? '').split(/[,\n;]/)) {
		const entry = raw.trim();
		if (!entry) continue;
		const split = entry.indexOf(':');
		const email = normalizeEmail(split < 0 ? entry : entry.slice(0, split));
		const phone = split < 0 ? undefined : entry.slice(split + 1).replace(/[\s()-]/g, '');
		if (!looksLikeEmail(email)) {
			problems.push(`"${entry}" does not start with an email address.`);
			continue;
		}
		if (phone !== undefined && !PHONE.test(phone)) {
			problems.push(`The phone number of ${email} is not in the form +491701234567.`);
			continue;
		}
		if (admins.has(email)) problems.push(`${email} is listed twice; the first entry counts.`);
		else admins.set(email, { email, ...(phone ? { phone } : {}) });
	}
	return { admins, problems };
}

let parsed: { from: string | undefined; list: AdminList } | undefined;
export function adminList(): AdminList {
	const text = env.ADMIN_EMAILS;
	if (!parsed || parsed.from !== text) parsed = { from: text, list: parseAdmins(text) };
	return parsed.list;
}

export const adminFor = (email: string): Admin | undefined => adminList().admins.get(normalizeEmail(email));
export const isAdminEmail = (email: string) => adminFor(email) !== undefined;

export const CHANNELS = ['sms', 'whatsapp', 'email'] as const;
export type Channel = (typeof CHANNELS)[number];

export type VonageSettings =
	| { ready: true; apiKey: string; apiSecret: string; baseUrl: string; channel: Channel; whatsappFrom?: string }
	| { ready: false; why: string };

export const DEFAULT_VONAGE_BASE = 'https://api.nexmo.com/v2/verify';

/** Whether admins can get a code at all, and if not, why, in words an admin can act on. */
export function vonageSettings(): VonageSettings {
	const { VONAGE_API_KEY, VONAGE_API_SECRET, VONAGE_BASE_URL, VONAGE_CHANNEL, VONAGE_WHATSAPP_FROM } = env;
	if (!VONAGE_API_KEY || !VONAGE_API_SECRET)
		return {
			ready: false,
			why: 'Team accounts need a one-time code to sign in, and the code service (Vonage) is not set up on this server: VONAGE_API_KEY and VONAGE_API_SECRET are missing.'
		};
	const channel = (VONAGE_CHANNEL || 'sms').trim().toLowerCase();
	if (!CHANNELS.includes(channel as Channel))
		return { ready: false, why: `VONAGE_CHANNEL is "${channel}"; it must be sms, whatsapp or email.` };
	if (channel === 'whatsapp' && !VONAGE_WHATSAPP_FROM)
		return { ready: false, why: 'Codes are set to go by WhatsApp, but VONAGE_WHATSAPP_FROM (the WhatsApp sender number) is missing.' };
	let baseUrl = DEFAULT_VONAGE_BASE;
	if (VONAGE_BASE_URL) {
		try {
			const url = new URL(VONAGE_BASE_URL);
			if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error();
			baseUrl = url.href.replace(/\/+$/, '');
		} catch {
			return { ready: false, why: `VONAGE_BASE_URL "${VONAGE_BASE_URL}" is not an address.` };
		}
	}
	return {
		ready: true,
		apiKey: VONAGE_API_KEY,
		apiSecret: VONAGE_API_SECRET,
		baseUrl,
		channel: channel as Channel,
		...(VONAGE_WHATSAPP_FROM ? { whatsappFrom: VONAGE_WHATSAPP_FROM.replace(/[^\d]/g, '') } : {})
	};
}

/**
 * How many brands one customer may start, and how many open invites a brand may hold: each brand
 * spends model and drawing credit, and each invite opens a sign-up. Our team is not limited.
 * `MAX_BRANDS_PER_ACCOUNT` changes the first (default 10).
 */
export const QUOTA = {
	get brandsPerAccount(): number {
		let text: string | undefined;
		try {
			text = env.MAX_BRANDS_PER_ACCOUNT;
		} catch {
			// Not declared (a test's stand-in for the settings): the default.
		}
		const set = Number.parseInt(text ?? '', 10);
		return Number.isFinite(set) && set > 0 ? set : 10;
	},
	openInvitesPerBrand: 20,
	/** New accounts the brand invites of one account may bring in a day (each invite opens a sign-up). */
	newAccountsPerDay: 20
};
