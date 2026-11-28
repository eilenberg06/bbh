import { GoogleGenAI } from '@google/genai';
import { GEMINI_API_KEY } from '$app/env/private';

const MODEL = 'gemini-3.8-flash';

const SYSTEM = `You are a voice agent that designs logos. Everything you say is spoken aloud: plain words, at most two short sentences, no lists, no markdown.
Start by asking whether this is for an existing startup or a fresh idea.
Then find out, one question at a time: the name (for a fresh idea, offer to suggest one), what the company does, and the look they want (mood, colours). For an existing startup also ask what should change about the current brand.
As soon as you know the name, what it does and a rough style, call generate_logos without asking for permission.
When the user asks for a change, call generate_logos again with a complete new request: nothing is remembered between calls.
After calling it, say in one sentence what is being drawn and that it takes a moment.`;

const tools = [
	{
		type: 'function' as const,
		name: 'generate_logos',
		description:
			'Start drawing logo candidates. Returns immediately; the pictures appear on screen when they are ready.',
		parameters: {
			type: 'object',
			properties: {
				name: { type: 'string', description: 'Company name exactly as it should be written.' },
				subject: {
					type: 'string',
					description:
						"The logo mark for a vector drawing model that can only draw real things: ONE concrete object or animal with its colour and pose or view, in a few words. Examples: 'a red fox, sitting, side view', 'a white coffee cup on a saucer, front view'. No abstract concepts, no text, never the word 'logo'."
				},
				logo_prompt: {
					type: 'string',
					description:
						'Full brief for an image model that draws the complete logo: the name as text, the mark, style, colours, plain background.'
				}
			},
			required: ['name', 'subject', 'logo_prompt']
		}
	}
];

export type LogoRequest = { name: string; subject: string; logo_prompt: string };

/** One user turn. The tool only records what to draw; the page starts the drawing itself. */
export async function chat(text: string, previousId?: string) {
	const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
	const base = { model: MODEL, system_instruction: SYSTEM, tools };

	let turn = await ai.interactions.create({
		...base,
		input: text,
		previous_interaction_id: previousId
	});

	let request: LogoRequest | undefined;
	const calls = (turn.steps ?? []).filter((step) => step.type === 'function_call');
	if (calls.length) {
		request = calls[calls.length - 1].arguments as LogoRequest;
		turn = await ai.interactions.create({
			...base,
			previous_interaction_id: turn.id,
			input: calls.map((call) => ({
				type: 'function_result' as const,
				name: call.name,
				call_id: call.id,
				result: 'Started. The pictures will appear on screen in a moment.'
			}))
		});
	}

	const reply = turn.output_text?.trim() || (request ? 'I am drawing that now.' : '');
	return { reply, interactionId: turn.id, request };
}
