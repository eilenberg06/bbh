// The admin list from ADMIN_EMAILS, and when the code service counts as set up.
import { describe, expect, it, vi } from 'vitest';

// Every name the module reads must exist on the mock, even when unset.
const env = vi.hoisted(
	() =>
		Object.fromEntries(
			['ADMIN_EMAILS', 'VONAGE_API_KEY', 'VONAGE_API_SECRET', 'VONAGE_CHANNEL', 'VONAGE_WHATSAPP_FROM', 'VONAGE_BASE_URL'].map((name) => [name, undefined])
		) as Record<string, string | undefined>
);
vi.mock('$app/env/private', () => env);

const { adminFor, isAdminEmail, parseAdmins, vonageSettings } = await import('./config.ts');

describe('the admin list', () => {
	it('reads email:phone pairs, with spaces, case and separators of all kinds', () => {
		const { admins, problems } = parseAdmins(' Ada@Example.com:+49 170 1234567 , bob@example.com:+4915112345678;\ncy@example.org ');
		expect(problems).toEqual([]);
		expect([...admins.values()]).toEqual([
			{ email: 'ada@example.com', phone: '+491701234567' },
			{ email: 'bob@example.com', phone: '+4915112345678' },
			{ email: 'cy@example.org' }
		]);
	});

	it('leaves out what it cannot read and says why', () => {
		const { admins, problems } = parseAdmins('not-an-email:+491701234567, ada@example.com:01701234567, bob@example.com:+491, cy@example.org, CY@example.org:+491701234567');
		expect([...admins.keys()]).toEqual(['cy@example.org']);
		expect(problems).toHaveLength(4);
		expect(problems.join(' ')).toMatch(/not-an-email/);
		expect(problems.join(' ')).toMatch(/ada@example.com/);
		expect(problems.join(' ')).toMatch(/listed twice/);
	});

	it('is empty when unset', () => {
		expect(parseAdmins(undefined).admins.size).toBe(0);
		expect(parseAdmins('').problems).toEqual([]);
	});

	it('follows the configuration, whatever case the email is typed in', () => {
		env.ADMIN_EMAILS = 'ada@example.com:+491701234567';
		expect(isAdminEmail(' ADA@example.com ')).toBe(true);
		expect(adminFor('ada@example.com')?.phone).toBe('+491701234567');
		expect(isAdminEmail('eve@example.com')).toBe(false);
		env.ADMIN_EMAILS = '';
		expect(isAdminEmail('ada@example.com')).toBe(false);
	});
});

describe('the code service settings', () => {
	it('are missing without key and secret, and say so', () => {
		Object.assign(env, { VONAGE_API_KEY: '', VONAGE_API_SECRET: 'x' });
		const settings = vonageSettings();
		expect(settings.ready).toBe(false);
		expect(!settings.ready && settings.why).toMatch(/VONAGE_API_KEY and VONAGE_API_SECRET/);
	});

	it('default to SMS through Vonage itself', () => {
		Object.assign(env, { VONAGE_API_KEY: 'key', VONAGE_API_SECRET: 'secret', VONAGE_CHANNEL: '', VONAGE_BASE_URL: '' });
		expect(vonageSettings()).toEqual({
			ready: true,
			apiKey: 'key',
			apiSecret: 'secret',
			baseUrl: 'https://api.nexmo.com/v2/verify',
			channel: 'sms'
		});
	});

	it('check the channel, the WhatsApp sender and the address', () => {
		Object.assign(env, { VONAGE_API_KEY: 'key', VONAGE_API_SECRET: 'secret' });
		env.VONAGE_CHANNEL = 'pigeon';
		expect(vonageSettings().ready).toBe(false);
		env.VONAGE_CHANNEL = 'whatsapp';
		expect(vonageSettings().ready).toBe(false);
		env.VONAGE_WHATSAPP_FROM = '+44 7700 900000';
		expect(vonageSettings()).toMatchObject({ ready: true, channel: 'whatsapp', whatsappFrom: '447700900000' });
		env.VONAGE_CHANNEL = 'Email';
		env.VONAGE_BASE_URL = 'http://127.0.0.1:9999/v2/verify/';
		expect(vonageSettings()).toMatchObject({ ready: true, channel: 'email', baseUrl: 'http://127.0.0.1:9999/v2/verify' });
		env.VONAGE_BASE_URL = 'not an address';
		expect(vonageSettings().ready).toBe(false);
	});
});
