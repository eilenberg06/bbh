import { ESPRESSO_API_KEY } from '$app/env/private';

const ENDPOINT = 'https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1/chat/completions';
/** The guide's upper limit for one picture. */
const TIMEOUT = 300_000;

/** What a person reads when F13 is down, slow or failing on its side, whatever the wire said. */
export const DRAWING_SERVICE_DOWN = 'The drawing service is not answering right now; try again later, or draw it as a stylised mark';

/**
 * F13 is down or failing on its side (HTTP 5xx, its `generation_failed`, no answer, a timeout).
 * Asking again at once rarely helps (it answered `generation_failed` for an hour in one trial), so
 * callers should not retry on their own: tell the person, with `message`, which is
 * `DRAWING_SERVICE_DOWN`. `detail` keeps what F13 said, for the server log.
 */
export class DrawingServiceDown extends Error {
	constructor(readonly detail: string) {
		super(DRAWING_SERVICE_DOWN);
		this.name = 'DrawingServiceDown';
	}
}

/**
 * F13 Espresso draws one real thing as SVG. It is not a logo model, so it gets
 * the mark only ("a red fox, sitting"). Returns the SVG source, unchecked (`checkedSvg` is the
 * caller's). One picture per request, up to 300 s, no retries (per the Espresso guide). Errors are
 * one sentence a person can read: F13 down or failing on its side (seen: HTTP 502
 * `generation_failed` after 9 s and after 135 s) is `DrawingServiceDown`, whatever the wire said.
 */
function down(detail: string): DrawingServiceDown {
	console.error(`[f13] ${detail}`);
	return new DrawingServiceDown(detail);
}

export async function f13Svg(subject: string): Promise<string> {
	let response: Response;
	try {
		response = await fetch(ENDPOINT, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${ESPRESSO_API_KEY}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({ model: 'espresso', messages: [{ role: 'user', content: subject }] }),
			signal: AbortSignal.timeout(TIMEOUT)
		});
	} catch (e) {
		if (e instanceof Error && e.name === 'TimeoutError') throw down('no drawing within 300 s');
		const cause = (e as { cause?: { code?: string } }).cause?.code;
		throw down(`could not reach F13${cause ? ` (${cause})` : ''}`);
	}
	const raw = await response.text();
	let body: any;
	try {
		body = JSON.parse(raw);
	} catch {
		// Not JSON, e.g. an HTML error page from a gateway in front of F13.
		const said = `F13 ${response.status}: ${raw.slice(0, 200) || response.statusText}`;
		throw response.status >= 500 || response.status === 429 ? down(said) : new Error(said);
	}
	if (!response.ok) {
		const code = body.error?.code;
		const said = `F13 ${response.status} ${code ?? ''}: ${body.error?.message ?? response.statusText}`;
		if (code === 'unsupported_request') throw new Error('F13 could not draw that');
		if (code === 'generation_failed' || response.status >= 500 || response.status === 429) throw down(said);
		if (response.status === 401 || response.status === 403) throw new Error('The F13 key is missing, invalid or expired');
		throw new Error(said);
	}
	const svg: string | undefined = body.choices?.[0]?.message?.content;
	if (!svg?.startsWith('<svg')) throw new Error('F13 returned no SVG');
	return svg;
}
