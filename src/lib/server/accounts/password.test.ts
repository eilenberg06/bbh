// Password hashing: the stored form, right and wrong passwords, salts, damaged hashes, the rules for a new one.
import { describe, expect, it } from 'vitest';
import { burnPasswordCheck, hashPassword, passwordProblem, verifyPassword } from './password.ts';

describe('passwords', () => {
	it('stores scrypt with its parameters and a salt, and checks right and wrong', async () => {
		const hash = await hashPassword('correct horse battery');
		expect(hash).toMatch(/^scrypt\$32768\$8\$1\$[\w-]{22}\$[\w-]{86}$/);
		expect(await verifyPassword('correct horse battery', hash)).toBe(true);
		expect(await verifyPassword('correct horse batterY', hash)).toBe(false);
		expect(await verifyPassword('', hash)).toBe(false);
	});

	it('uses a new salt every time', async () => {
		const [a, b] = await Promise.all([hashPassword('same password'), hashPassword('same password')]);
		expect(a).not.toBe(b);
		expect(await verifyPassword('same password', b)).toBe(true);
	});

	it('treats the same text in another Unicode form as the same password', async () => {
		const hash = await hashPassword('café au lait!');
		expect(await verifyPassword('café au lait!', hash)).toBe(true);
	});

	it('refuses damaged or foreign hashes instead of throwing', async () => {
		const hash = await hashPassword('a long password');
		const parts = hash.split('$');
		for (const bad of [
			'',
			'plain',
			`bcrypt$${parts.slice(1).join('$')}`,
			[...parts.slice(0, 5), parts[5].slice(0, -4)].join('$'),
			['scrypt', 2 ** 24, 8, 1, parts[4], parts[5]].join('$'),
			['scrypt', 'x', 8, 1, parts[4], parts[5]].join('$')
		])
			expect(await verifyPassword('a long password', bad)).toBe(false);
	});

	it('spends a check on an account that does not exist', async () => {
		const start = performance.now();
		await burnPasswordCheck('anything at all');
		expect(performance.now() - start).toBeGreaterThan(1);
	});

	it('says what is wrong with a new password', () => {
		expect(passwordProblem('short')).toMatch(/at least 10/);
		expect(passwordProblem('x'.repeat(201))).toMatch(/at most 200/);
		expect(passwordProblem('ada@example.com', 'Ada@Example.com')).toMatch(/email/);
		expect(passwordProblem('aaaaaaaaaaaa')).toMatch(/different characters/);
		expect(passwordProblem('a decent passphrase')).toBeUndefined();
	});
});
