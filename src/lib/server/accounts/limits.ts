import { createHash } from 'node:crypto';
import { JsonFile } from './json-file.ts';

/**
 * Rate limits that hold without a database: for each rule and key (an email, an address, an
 * account), the times of the recent attempts, in memory and in one file in the data folder, so a
 * restart does not open a lockout early. Keys are stored hashed: the file says nothing about who
 * tried what from where.
 *
 * A key is locked once `max` attempts fall inside `window`; it opens again as the oldest of them
 * leaves the window. The email is the key for sign-in failures whether or not an account has it,
 * so a lockout reads the same either way and tells nobody which emails exist.
 */

export type Rule = { name: string; max: number; windowMs: number };

const MINUTE = 60_000;
export const RULES = {
	/** Wrong passwords for one email. */
	passwordPerEmail: { name: 'password-email', max: 5, windowMs: 15 * MINUTE },
	/** Every sign-in attempt from one address, right or wrong, so many emails cannot be tried in turn. */
	signInPerAddress: { name: 'signin-address', max: 30, windowMs: 15 * MINUTE },
	/** Accounts made from one address. */
	signUpPerAddress: { name: 'signup-address', max: 10, windowMs: 60 * MINUTE },
	/** Codes typed in by one account (Vonage itself ends a request after three wrong ones). */
	codePerAccount: { name: 'code-account', max: 8, windowMs: 15 * MINUTE },
	/** Codes sent to one account: each one is a text message we pay for. */
	codesSentPerAccount: { name: 'send-account', max: 4, windowMs: 30 * MINUTE },
	/** Codes sent because of one address. */
	codesSentPerAddress: { name: 'send-address', max: 10, windowMs: 60 * MINUTE },
	/** Wrong current passwords when changing it. */
	passwordChange: { name: 'change-account', max: 5, windowMs: 15 * MINUTE }
} as const satisfies Record<string, Rule>;

export type Verdict = { ok: true } | { ok: false; retryAfterMs: number };

type Hits = Record<string, number[]>;

export class Limits {
	readonly #file: JsonFile<Hits>;
	readonly #now: () => number;

	constructor(options: { key?: string; now?: () => number } = {}) {
		this.#file = new JsonFile<Hits>(options.key ?? 'rate-limits.json', () => ({}), 'reset');
		this.#now = options.now ?? Date.now;
	}

	#id(rule: Rule, key: string) {
		return `${rule.name}:${createHash('sha256').update(key.toLowerCase()).digest('base64url').slice(0, 22)}`;
	}

	#recent(hits: number[] | undefined, rule: Rule, now: number) {
		return (hits ?? []).filter((time) => time > now - rule.windowMs);
	}

	/** Whether another attempt is allowed now, without counting one. */
	async check(rule: Rule, key: string): Promise<Verdict> {
		const now = this.#now();
		const recent = this.#recent((await this.#file.read())[this.#id(rule, key)], rule, now);
		if (recent.length < rule.max) return { ok: true };
		return { ok: false, retryAfterMs: recent[recent.length - rule.max] + rule.windowMs - now };
	}

	/** Counts one attempt. Old ones are dropped from every key on the way, so the file stays small. */
	async hit(rule: Rule, key: string): Promise<void> {
		const now = this.#now();
		const id = this.#id(rule, key);
		await this.#file.update((all) => {
			for (const name of Object.keys(all)) {
				const kept = all[name].filter((time) => time > now - 24 * 60 * MINUTE);
				if (kept.length) all[name] = kept;
				else delete all[name];
			}
			all[id] = [...this.#recent(all[id], rule, now), now].slice(-rule.max * 2);
		});
	}

	/** Checks and, if allowed, counts: for attempts that count whatever their outcome. */
	async take(rule: Rule, key: string): Promise<Verdict> {
		const verdict = await this.check(rule, key);
		if (verdict.ok) await this.hit(rule, key);
		return verdict;
	}

	/** Forgets a key's attempts: after a right password, the wrong ones before it no longer count. */
	async clear(rule: Rule, key: string): Promise<void> {
		const id = this.#id(rule, key);
		if (!(await this.#file.read())[id]) return;
		await this.#file.update((all) => void delete all[id]);
	}
}

/** "Too many tries. Wait 12 minutes, then try again." The same words for every rule and key. */
export function lockoutMessage(verdict: { retryAfterMs: number }, what = 'tries'): string {
	const minutes = Math.max(1, Math.ceil(verdict.retryAfterMs / MINUTE));
	return `Too many ${what}. Wait ${minutes} minute${minutes === 1 ? '' : 's'}, then try again.`;
}

export const limits = new Limits();
