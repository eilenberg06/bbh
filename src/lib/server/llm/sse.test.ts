// The event-stream reader: events split across reads at any byte, any line ending, and the end marker.
import { describe, expect, it } from 'vitest';
import { sseData } from './sse.ts';

function body(...pieces: string[]): ReadableStream<Uint8Array> {
	const bytes = pieces.map((piece) => new TextEncoder().encode(piece));
	return new ReadableStream({
		pull(controller) {
			const next = bytes.shift();
			if (next) controller.enqueue(next);
			else controller.close();
		}
	});
}

async function all(stream: ReadableStream<Uint8Array>) {
	const out: string[] = [];
	for await (const data of sseData(stream)) out.push(data);
	return out;
}

describe('sseData', () => {
	it('reads events cut at any point, also inside a character and between \\r and \\n', async () => {
		const text = 'data: {"a":"é"}\r\n\r\n: keep-alive\r\n\r\ndata: {"b":2}\r\n\r\n';
		const bytes = new TextEncoder().encode(text);
		for (let cut = 1; cut < bytes.length; cut++) {
			const stream = new ReadableStream<Uint8Array>({
				start(controller) {
					controller.enqueue(bytes.slice(0, cut));
					controller.enqueue(bytes.slice(cut));
					controller.close();
				}
			});
			expect(await all(stream)).toEqual(['{"a":"é"}', '{"b":2}']);
		}
	});

	it('joins data lines, skips other fields, and stops at [DONE]', async () => {
		expect(await all(body('event: x\ndata: one\ndata: two\n\n', 'data:three\n\ndata: [DONE]\n\ndata: after\n\n'))).toEqual(['one\ntwo', 'three']);
	});

	it('keeps a last event that has no blank line after it', async () => {
		expect(await all(body('data: last'))).toEqual(['last']);
	});
});
