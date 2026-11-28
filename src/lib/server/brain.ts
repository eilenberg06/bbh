import Anthropic from '@anthropic-ai/sdk';
import { ANTHROPIC_API_KEY } from '$app/env/private';

// The agent's brain. Thinking is always on for this model; "low" effort keeps voice turns quick.
const MODEL = 'claude-opus-5-5';

const SYSTEM = `You are a voice agent that designs logos. Everything you say is spoken aloud: plain words, at most two short sentences, no lists, no markdown.
Start by asking whether this is for an existing startup or a fresh idea.
Then find out, one question at a time: the name (for a fresh idea, offer to suggest one), what the company does, and the look they want (mood, colours). For an existing startup also ask what should change about the current brand.
As soon as you know the name, what it does and a rough style, call generate_logos without asking for permission.
When the user asks for a change, call generate_logos again with a complete new request: nothing is remembered between calls.
After calling it, say in one sentence what is being drawn and that it takes a moment.`;

const tools: Anthropic.Beta.BetaTool[] = [
	{
		name: 'generate_logos',
		description:
			'Start drawing logo candidates. Returns immediately; the pictures appear on screen when they are ready.',
		strict: true,
		input_schema: {
			type: 'object',
			properties: {
				name: { type: 'string', description: 'Company name exactly as it should be written.' },
				subject: {
					type: 'string',
					description:
						"The logo mark for a vector drawing model that can only draw real things: ONE concrete object or animal with its colour and pose or view, in a few words. Examples: 'a red fox, sitting, side view', 'a white coffee cup on a saucer, front view'. No abstract concepts, no text, never the word 'logo'."
				}
			},
			required: ['name', 'subject'],
			additionalProperties: false
		}
	}
];

export type History = Anthropic.Beta.BetaMessageParam[];
export type LogoRequest = { name: string; subject: string };

/**
 * One user turn. The API is stateless, so the page keeps the history and sends it back each time;
 * it must come back unchanged (it contains the model's thinking blocks).
 * The tool only records what to draw; the page starts the drawing itself.
 */
export async function chat(text: string, history: History = []) {
	const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY });
	const messages: History = [...history, { role: 'user', content: text }];
	let request: LogoRequest | undefined;
	let reply = '';

	// Normally one round, or two when the tool is called. The cap only guards against a loop.
	for (let round = 0; round < 3; round++) {
		const response = await client.beta.messages.create({
			model: MODEL,
			max_tokens: 16000,
			system: SYSTEM,
			tools,
			output_config: { effort: 'low' },
			// If a safety classifier declines the request, let the API retry on a fallback model.
			betas: ['server-side-fallback-2026-07-01'],
			fallbacks: 'default',
			messages
		});
		if (response.stop_reason === 'refusal') {
			reply = 'Sorry, I cannot help with that. Tell me about your company instead.';
			break;
		}
		messages.push({ role: 'assistant', content: response.content });
		reply = response.content
			.filter((block) => block.type === 'text')
			.map((block) => block.text)
			.join(' ')
			.trim();

		const calls = response.content.filter((block) => block.type === 'tool_use');
		if (response.stop_reason !== 'tool_use' || !calls.length) break;
		request = calls[calls.length - 1].input as LogoRequest;
		messages.push({
			role: 'user',
			content: calls.map((call) => ({
				type: 'tool_result' as const,
				tool_use_id: call.id,
				content: 'Started. The pictures will appear on screen in a moment.'
			}))
		});
	}

	return { reply: reply || (request ? 'I am drawing that now.' : ''), history: messages, request };
}

/** Readable message for the page when the Anthropic call fails. */
export function describeError(error: unknown): string {
	if (error instanceof Anthropic.AuthenticationError) return 'Anthropic API key is missing or invalid';
	if (error instanceof Anthropic.RateLimitError) return 'Anthropic rate limit reached, try again shortly';
	if (error instanceof Anthropic.APIError) return `Anthropic ${error.status ?? ''}: ${error.message}`;
	return error instanceof Error ? error.message : String(error);
}
