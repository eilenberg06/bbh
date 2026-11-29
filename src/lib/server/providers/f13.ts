import { ESPRESSO_API_KEY } from '$app/env/private';

const ENDPOINT = 'https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1/chat/completions';
/** The guide's upper limit for one picture. */
const TIMEOUT = 300_000;

/**
 * F13 Espresso draws one real thing as SVG. It is not a logo model, so it gets
 * the mark only ("a red fox, sitting"). Returns the SVG source, unchecked (`checkedSvg` is the
 * caller's). One picture per request, up to 300 s, no retries (per the Espresso guide). Errors are
 * one sentence a person can read: a drawing that failed after two minutes (seen: HTTP 502
 * `generation_failed`) says to try again rather than showing the wire.
 */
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
		if (e instanceof Error && e.name === 'TimeoutError') throw new Error('F13 did not finish the drawing within 300 s');
		const cause = (e as { cause?: { code?: string } }).cause?.code;
		throw new Error(`Could not reach F13${cause ? ` (${cause})` : ''}`);
	}
	const raw = await response.text();
	let body: any;
	try {
		body = JSON.parse(raw);
	} catch {
		// Not JSON, e.g. an HTML error page from a gateway in front of F13.
		throw new Error(`F13 ${response.status}: ${raw.slice(0, 200) || response.statusText}`);
	}
	if (!response.ok) {
		const code = body.error?.code;
		if (code === 'unsupported_request') throw new Error('F13 could not draw that');
		if (code === 'generation_failed') throw new Error('F13 could not make the picture this time; asking again may work');
		if (response.status === 401 || response.status === 403) throw new Error('The F13 key is missing, invalid or expired');
		throw new Error(`F13 ${response.status} ${code ?? ''}: ${body.error?.message ?? response.statusText}`);
	}
	const svg: string | undefined = body.choices?.[0]?.message?.content;
	if (!svg?.startsWith('<svg')) throw new Error('F13 returned no SVG');
	return svg;
}
