// The second try of a capture's start address: only after a cut connection, once more as given,
// then once under the other of the site's two names, and never past the time that is left.
import { describe, expect, it } from 'vitest';
import { CUT_OFF_ADVICE, CUT_OFF_REASON, otherForm, readStart } from './start.ts';
import { plainError } from './run.ts';
import { plainReason } from '../intake/website/failure.ts';
import { skippedLine } from '../intake/website/extract.ts';

const cutOff = (url: string) => new Error(`page.goto: net::ERR_CONNECTION_CLOSED at ${url}`);
const noWait = { wait: async () => {} };

/** A stand-in for opening a page: answers per address from a list, and notes what was asked. */
function site(answers: Record<string, (Error | string)[]>) {
	const asked: string[] = [];
	const read = async (url: string) => {
		asked.push(url);
		const answer = answers[url]?.shift() ?? new Error(`page.goto: net::ERR_NAME_NOT_RESOLVED at ${url}`);
		if (answer instanceof Error) throw answer;
		return answer;
	};
	return { asked, read };
}

describe('the other form of an address', () => {
	it('adds www to a bare domain and takes it off one that has it', () => {
		expect(otherForm('https://reson8.dev/')).toBe('https://www.reson8.dev/');
		expect(otherForm('https://www.reson8.dev/about?x=1')).toBe('https://reson8.dev/about?x=1');
		expect(otherForm('https://example.co.uk/')).toBe('https://www.example.co.uk/');
		expect(otherForm('http://www.example.com.au:8080/')).toBe('http://example.com.au:8080/');
	});
	it('has none for a subdomain, an IP address, a single word or nonsense', () => {
		for (const address of ['https://shop.example.com/', 'https://a.b.example.com/', 'http://127.0.0.1:4173/', 'http://[2606:4700::1]/', 'http://localhost:3000/', 'https://www.com/', 'not an address']) expect(otherForm(address), address).toBeUndefined();
	});
});

describe('reading the start address', () => {
	it('reads it once when it answers', async () => {
		const { asked, read } = site({ 'https://example.com/': ['home'] });
		expect(await readStart('https://example.com/', read, noWait)).toEqual({ page: 'home', url: 'https://example.com/' });
		expect(asked).toEqual(['https://example.com/']);
	});
	it('tries once more after a pause when the connection was cut', async () => {
		const { asked, read } = site({ 'https://example.com/': [cutOff('https://example.com/'), 'home'] });
		const waits: number[] = [];
		expect(await readStart('https://example.com/', read, { wait: async (ms) => void waits.push(ms) })).toEqual({ page: 'home', url: 'https://example.com/' });
		expect(asked).toHaveLength(2);
		expect(waits).toEqual([1500]);
	});
	it('then reads the www form, and says which address it read instead', async () => {
		const { asked, read } = site({ 'https://reson8.dev/': [cutOff('https://reson8.dev/'), new Error('page.goto: net::ERR_EMPTY_RESPONSE')], 'https://www.reson8.dev/': ['home'] });
		expect(await readStart('https://reson8.dev/', read, noWait)).toEqual({ page: 'home', url: 'https://www.reson8.dev/', insteadOf: 'https://reson8.dev/' });
		expect(asked).toEqual(['https://reson8.dev/', 'https://reson8.dev/', 'https://www.reson8.dev/']);
	});
	it('and the bare form of a www address', async () => {
		const { read } = site({ 'https://www.example.com/': [cutOff('a'), cutOff('b')], 'https://example.com/': ['home'] });
		expect((await readStart('https://www.example.com/', read, noWait)).url).toBe('https://example.com/');
	});
	it('gives up with the first failure, which is about the address that was given', async () => {
		const first = cutOff('https://example.com/');
		const { asked, read } = site({ 'https://example.com/': [first, cutOff('second')] });
		await expect(readStart('https://example.com/', read, noWait)).rejects.toBe(first);
		expect(asked).toEqual(['https://example.com/', 'https://example.com/', 'https://www.example.com/']);
	});
	it('does not try again after an answer: a refusal, a missing page, a certificate, a timeout, a private address', async () => {
		for (const message of ['the site refused the browser (HTTP 403)', 'the site answered with HTTP 404', 'page.goto: net::ERR_CERT_AUTHORITY_INVALID', 'page.goto: Timeout 30000ms exceeded.', 'page.goto: net::ERR_TUNNEL_CONNECTION_FAILED', '127.0.0.1 is an address on a private network or on this server, which a capture does not open.']) {
			const { asked, read } = site({ 'https://example.com/': [new Error(message)], 'https://www.example.com/': ['home'] });
			await expect(readStart('https://example.com/', read, noWait)).rejects.toThrow(message);
			expect(asked, message).toEqual(['https://example.com/']);
		}
	});
	it('stops at a second failure of another kind without trying the other name', async () => {
		const { asked, read } = site({ 'https://example.com/': [cutOff('x'), new Error('the site answered with HTTP 500')], 'https://www.example.com/': ['home'] });
		await expect(readStart('https://example.com/', read, noWait)).rejects.toThrow('HTTP 500');
		expect(asked).toHaveLength(2);
	});
	it('makes no further try when there is no time left for one', async () => {
		const { asked, read } = site({ 'https://example.com/': [cutOff('x'), 'home'] });
		await expect(readStart('https://example.com/', read, { ...noWait, mayRetry: () => false })).rejects.toThrow('ERR_CONNECTION_CLOSED');
		expect(asked).toHaveLength(1);
		// Time for the second try, none for the third.
		const second = site({ 'https://example.com/': [cutOff('x'), cutOff('y')], 'https://www.example.com/': ['home'] });
		let asks = 0;
		await expect(readStart('https://example.com/', second.read, { ...noWait, mayRetry: () => ++asks === 1 })).rejects.toThrow('ERR_CONNECTION_CLOSED');
		expect(second.asked).toHaveLength(2);
	});
});

describe('the sentence when it still fails', () => {
	const sentence = `${CUT_OFF_REASON}. ${CUT_OFF_ADVICE}`;
	it('says that the site closed the connection and what the person can do', () => {
		expect(sentence).toBe("the site closed the connection. It may turn away automated visitors; try the www address, or add the brand's material as files");
		for (const message of ['page.goto: net::ERR_CONNECTION_CLOSED at https://reson8.dev/', 'page.goto: net::ERR_CONNECTION_RESET at x', 'page.goto: net::ERR_EMPTY_RESPONSE at x']) {
			expect(plainError(new Error(message))).toBe(sentence);
			expect(plainReason(message)).toBe(sentence);
		}
		expect(plainReason('read ECONNRESET')).toBe(sentence);
	});
	it("passes through the website reader's own wording unchanged", () => {
		// What run.ts sends as the capture's error, as the reader shows it after "The capture of … stopped:".
		expect(plainReason(`Reson8.dev could not be read: ${sentence}.`)).toBe(`Reson8.dev could not be read: ${sentence}`);
	});
	it('gives one inner page that was cut off the reason alone', () => {
		expect(skippedLine('/about on the site (page.goto: net::ERR_CONNECTION_RESET at https://example.com/about)').reason).toBe('the site closed the connection');
	});
	it('says so when the server could not connect at all', () => {
		expect(plainError(new Error('page.goto: net::ERR_TUNNEL_CONNECTION_FAILED at https://example.com/'))).toBe('this server could not connect to the site; try again in a moment');
	});
});
