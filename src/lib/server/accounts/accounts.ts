import { randomBytes } from 'node:crypto';
import { looksLikeEmail, normalizeEmail } from './config.ts';
import { JsonFile } from './json-file.ts';
import { burnPasswordCheck, hashPassword, passwordProblem, verifyPassword } from './password.ts';

/**
 * The accounts: an email and a hashed password each, in `accounts.json` in the data folder. Whether
 * an account is an admin is not stored here; it follows from the server's configuration
 * (`ADMIN_EMAILS`) every time, so taking someone off that list takes effect at once.
 */

export type Account = {
	id: string;
	/** Lower case, trimmed. */
	email: string;
	passwordHash: string;
	createdAt: string;
	passwordChangedAt: string;
	lastSignInAt?: string;
};

type Accounts = { accounts: Account[] };

export const accountsFile = new JsonFile<Accounts>('accounts.json', () => ({ accounts: [] }));

export const newId = (bytes = 12) => randomBytes(bytes).toString('base64url');

export async function listAccounts(): Promise<Account[]> {
	return (await accountsFile.read()).accounts;
}

export async function findAccount(email: string): Promise<Account | undefined> {
	const wanted = normalizeEmail(email);
	return (await listAccounts()).find((account) => account.email === wanted);
}

export async function accountById(id: string): Promise<Account | undefined> {
	return (await listAccounts()).find((account) => account.id === id);
}

export type Created = { ok: true; account: Account } | { ok: false; field: 'email' | 'password'; message: string };

/** What is wrong with an email and password for a new account, before anything is hashed. */
export function newAccountProblem(email: string, password: string): Exclude<Created, { ok: true }> | undefined {
	if (!looksLikeEmail(normalizeEmail(email))) return { ok: false, field: 'email', message: 'Enter an email address, like name@example.com.' };
	const problem = passwordProblem(password, email);
	return problem ? { ok: false, field: 'password', message: problem } : undefined;
}

/** Creates an account from a password, or from a hash made earlier (an admin's sign-up waits for the code). */
export async function createAccount(email: string, password: { plain: string } | { hash: string }, id = newId()): Promise<Created> {
	if ('plain' in password) {
		const problem = newAccountProblem(email, password.plain);
		if (problem) return problem;
	}
	const passwordHash = 'plain' in password ? await hashPassword(password.plain) : password.hash;
	const now = new Date().toISOString();
	return accountsFile.update((all): Created => {
		const wanted = normalizeEmail(email);
		if (all.accounts.some((account) => account.email === wanted))
			return { ok: false, field: 'email', message: 'There is already an account with this email. Sign in instead.' };
		const account: Account = { id, email: wanted, passwordHash, createdAt: now, passwordChangedAt: now };
		all.accounts.push(account);
		return { ok: true, account };
	});
}

/**
 * The account for this email and password, or undefined. Takes as long without an account as with
 * a wrong password.
 */
export async function checkPassword(email: string, password: string): Promise<Account | undefined> {
	const account = await findAccount(email);
	if (!account) {
		await burnPasswordCheck(password);
		return undefined;
	}
	return (await verifyPassword(password, account.passwordHash)) ? account : undefined;
}

export async function setPassword(id: string, password: string): Promise<{ ok: true } | { ok: false; message: string }> {
	const account = await accountById(id);
	if (!account) return { ok: false, message: 'This account no longer exists.' };
	const problem = passwordProblem(password, account.email);
	if (problem) return { ok: false, message: problem };
	const passwordHash = await hashPassword(password);
	await accountsFile.update((all) => {
		const stored = all.accounts.find((entry) => entry.id === id);
		if (stored) Object.assign(stored, { passwordHash, passwordChangedAt: new Date().toISOString() });
	});
	return { ok: true };
}

export async function noteSignIn(id: string): Promise<void> {
	await accountsFile.update((all) => {
		const stored = all.accounts.find((entry) => entry.id === id);
		if (stored) stored.lastSignInAt = new Date().toISOString();
	});
}
