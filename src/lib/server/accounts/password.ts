import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

/**
 * Passwords, hashed with Node's own scrypt: a random salt per account, and the comparison takes the
 * same time whether the first byte or the last one differs. The stored form names its parameters
 * (`scrypt$<N>$<r>$<p>$<salt>$<hash>`), so they can be raised later without breaking old accounts.
 */

const N = 2 ** 15;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

export const MIN_PASSWORD = 10;
export const MAX_PASSWORD = 200;

function derive(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
	// scrypt needs 128 * N * r bytes; Node's default ceiling (32 MB) is exactly that for N = 2^15, r = 8.
	const options: ScryptOptions = { N: n, r, p, maxmem: 256 * n * r };
	return new Promise((resolve, reject) =>
		scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, options, (error, key) => (error ? reject(error) : resolve(key)))
	);
}

export async function hashPassword(password: string): Promise<string> {
	const salt = randomBytes(SALT_LENGTH);
	const key = await derive(password, salt, N, R, P);
	return ['scrypt', N, R, P, salt.toString('base64url'), key.toString('base64url')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	const parts = stored.split('$');
	if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
	const [n, r, p] = parts.slice(1, 4).map(Number);
	if (![n, r, p].every((value) => Number.isInteger(value) && value > 0) || n > 2 ** 20) return false;
	const salt = Buffer.from(parts[4], 'base64url');
	const expected = Buffer.from(parts[5], 'base64url');
	if (expected.length !== KEY_LENGTH) return false;
	const key = await derive(password, salt, n, r, p);
	return timingSafeEqual(key, expected);
}

// A hash of nothing in particular, so an email without an account takes as long to refuse as a
// wrong password: the time an answer takes must not tell whether the account exists.
let decoy: Promise<string> | undefined;
export async function burnPasswordCheck(password: string): Promise<void> {
	decoy ??= hashPassword(randomBytes(12).toString('hex'));
	await verifyPassword(password, await decoy);
}

/** What is wrong with a new password, in plain words, or undefined if it will do. */
export function passwordProblem(password: string, email?: string): string | undefined {
	if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
	if (password.length > MAX_PASSWORD) return `Use at most ${MAX_PASSWORD} characters.`;
	if (email && password.trim().toLowerCase() === email.toLowerCase()) return 'Use something other than your email address.';
	if (new Set(password).size < 4) return 'Use more than a few different characters.';
	return undefined;
}
