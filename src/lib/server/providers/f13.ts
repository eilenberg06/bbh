import { ESPRESSO_API_KEY } from '$app/env/private';

const ENDPOINT = 'https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1/chat/completions';

/**
 * F13 Espresso draws one real thing as SVG. It is not a logo model, so it gets
 * the mark only ("a red fox, sitting"). Returns a data URL.
 * One picture per request, up to 300 s, no retries (per the Espresso guide).
 */
export async function f13Mark(subject: string): Promise<string> {
	const response = await fetch(ENDPOINT, {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${ESPRESSO_API_KEY}`,
			'Content-Type': 'application/json'
		},
		body: JSON.stringify({ model: 'espresso', messages: [{ role: 'user', content: subject }] }),
		signal: AbortSignal.timeout(300_000)
	});
	const body = await response.json();
	if (!response.ok) {
		if (body.error?.code === 'unsupported_request') throw new Error('F13 could not draw that');
		throw new Error(`F13 ${response.status} ${body.error?.code}: ${body.error?.message}`);
	}
	const svg: string | undefined = body.choices?.[0]?.message?.content;
	if (!svg?.startsWith('<svg')) throw new Error('F13 returned no SVG');
	return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
