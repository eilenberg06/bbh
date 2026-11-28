// Reads a server-sent event stream (the body of a streamed Gemini answer) into its `data:` payloads.

/**
 * Yields the data of each event, in order. Lines are split on any line ending, `data:` lines of
 * one event are joined with a newline, comments and other fields are skipped, and `[DONE]` ends it.
 */
export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
	const decoder = new TextDecoder();
	const reader = body.getReader();
	let buffer = '';
	let data: string[] = [];
	const flush = function* () {
		if (data.length) yield data.join('\n');
		data = [];
	};
	try {
		for (;;) {
			const { value, done } = await reader.read();
			buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
			// A trailing \r may be the first half of \r\n; hold it back so it does not end an event early.
			const carry = !done && buffer.endsWith('\r') ? '\r' : '';
			const lines = buffer.slice(0, buffer.length - carry.length).split(/\r\n|\r|\n/);
			// The last piece may be half a line; keep it for the next read (or the end).
			buffer = done ? '' : lines.pop()! + carry;
			for (const line of lines) {
				if (line === '') {
					for (const payload of flush()) {
						if (payload === '[DONE]') return;
						yield payload;
					}
				} else if (line.startsWith('data:')) data.push(line.slice(line[5] === ' ' ? 6 : 5));
			}
			if (done) {
				for (const payload of flush()) if (payload !== '[DONE]') yield payload;
				return;
			}
		}
	} finally {
		reader.releaseLock();
		await body.cancel().catch(() => {});
	}
}
