// One picture from a Gemini image model, through Google's OpenAI-compatible images endpoint.
//
// Wire facts, checked in the cloud session (November 2026) with the key this app uses:
// - The key only opens the OpenAI-compatible service; the native `generateContent` and the
//   Interactions API answer 401 "API_KEY_SERVICE_BLOCKED".
// - `POST .../openai/images/generations` with `response_format: "b64_json"` answers
//   `{ "data": [{ "b64_json": "..." }], "model": "..." }`: one JPEG of about 1264 × 848 for 3:2
//   (1K), in about 12 s.
// - Only some image models are routed to Gemini there: `gemini-3-pro-image-preview` and
//   `gemini-2.5-flash-image` answer; `gemini-3.1-flash-image`, `gemini-3-pro-image`,
//   `nano-banana-pro-preview` and `gemini-nano-banana-2.1` get 404 "... is not supported for
//   predict". The chat endpoint makes the picture but cannot hand it back (400 "Unhandled
//   generated data mime type: image/jpeg"), so it is no way round.
// - `aspect_ratio` goes beside the OpenAI fields; it must be one of 1:1, 1:4, 1:8, 2:3, 3:2, 3:4,
//   4:1, 4:3, 4:5, 5:4, 8:1, 9:16, 16:9, 21:9. `size` and `aspect_ratio` cannot both be set.
// - A refusal is HTTP 200 without `data`: `{ "model": "gemini-3-pro-image-preview" }`.
// - Errors are `{ "error": { "code", "message", "status" } }` (not the chat endpoint's list).
import * as privateEnv from '$app/env/private';
import { GEMINI_API_KEY } from '$app/env/private';
import { GeminiError, geminiErrorText } from '../llm/errors.ts';

export const IMAGE_DEFAULT_MODEL = 'gemini-3-pro-image-preview';
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/openai/';

/** The formats the person may ask for; all of them are ratios the model takes. */
export const FORMATS = ['3:2', '1:1', '4:5', '16:9', '9:16'] as const;
export type Format = (typeof FORMATS)[number];

/** The largest picture that is kept, in bytes. A 1K picture is under 1 MB; anything near this is not one. */
export const MAX_PICTURE = 15 * 1024 * 1024;

/** How long one picture may take before it is given up (they take about 12 s). */
const TIMEOUT = 150_000;

// Read by name: the declared variables' types are generated into node_modules, which checkouts
// sharing one node_modules see from another checkout's `src/env.ts`.
const configured = () => (privateEnv as Record<string, unknown>).GEMINI_IMAGE_MODEL;

export const imageModel = () => (typeof configured() === 'string' ? (configured() as string).trim() : '') || IMAGE_DEFAULT_MODEL;

/** True when a Gemini key is set. Claude makes no pictures, so an Anthropic key alone does not count. */
export const imageModelAvailable = () => Boolean(GEMINI_API_KEY?.trim());

// `GEMINI_BASE_URL` points the calls at a stand-in, as for the chat calls in `llm/gemini.ts`.
const endpoint = () => (process.env.GEMINI_BASE_URL?.trim() || ENDPOINT).replace(/\/*$/, '/');

/** The body of one request for one picture. */
export function imageRequest(prompt: string, format: Format, model = imageModel()): Record<string, unknown> {
	return { model, prompt, n: 1, response_format: 'b64_json', aspect_ratio: format };
}

/** A picture the model declined to make; the message is for the person. */
export class PictureRefused extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'PictureRefused';
	}
}

export type Picture = { bytes: Uint8Array; type: 'image/jpeg' | 'image/png' | 'image/webp'; extension: 'jpg' | 'png' | 'webp' };

/** What the bytes are, from their first bytes; never from what the answer claims. */
export function pictureType(bytes: Uint8Array): Picture['type'] | undefined {
	const at = (i: number, ...values: number[]) => values.every((value, j) => bytes[i + j] === value);
	if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
	if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
	if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
	return undefined;
}

const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;

/**
 * Reads the answer of the images endpoint into one picture. Throws `PictureRefused` when the model
 * gave no picture, and a plain error for one that is not a picture or too big.
 */
export function parseImageResponse(body: unknown): Picture {
	const data = (body as { data?: { b64_json?: unknown }[] } | null)?.data;
	const encoded = Array.isArray(data) ? data.find((entry) => typeof entry?.b64_json === 'string' && entry.b64_json)?.b64_json : undefined;
	if (typeof encoded !== 'string')
		throw new PictureRefused('Gemini declined to make this picture: it sent no image back, which is what its safety rules do. Other words for the subject usually work');
	if (encoded.length > Math.ceil(MAX_PICTURE / 3) * 4 + 4) throw new Error(`Gemini sent a picture over ${MAX_PICTURE / 1024 / 1024} MB, which is not kept`);
	const bytes = new Uint8Array(Buffer.from(encoded, 'base64'));
	const type = pictureType(bytes);
	if (!type) throw new Error('Gemini sent something that is not a JPEG, PNG or WebP picture, so it was not kept');
	return { bytes, type, extension: EXTENSIONS[type] };
}

/** A plain sentence for a failed request; a model that this endpoint does not serve gets advice. */
export function imageErrorText(status: number, body: string, model: string): string {
	if (status === 404 && /not supported for predict|not found/i.test(body))
		return `The image model "${model}" does not answer on Gemini's OpenAI-compatible endpoint. Set GEMINI_IMAGE_MODEL to ${IMAGE_DEFAULT_MODEL} or gemini-2.5-flash-image`;
	return geminiErrorText(status, body);
}

/** Asks for one picture. One retry for a busy server; throws `GeminiError`, `PictureRefused` or an `Error`. */
export async function makePicture(prompt: string, format: Format, signal?: AbortSignal): Promise<Picture> {
	const model = imageModel();
	const body = JSON.stringify(imageRequest(prompt, format, model));
	for (let attempt = 0; ; attempt++) {
		let response: Response;
		try {
			response = await fetch(`${endpoint()}images/generations`, {
				method: 'POST',
				headers: { 'content-type': 'application/json', authorization: `Bearer ${GEMINI_API_KEY}` },
				body,
				signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]) : AbortSignal.timeout(TIMEOUT)
			});
		} catch (e) {
			if ((e as Error).name === 'TimeoutError') throw new GeminiError(0, `Gemini took longer than ${TIMEOUT / 1000} s for one picture`);
			if (signal?.aborted) throw e;
			const cause = (e as { cause?: { code?: string; message?: string } }).cause;
			throw new GeminiError(0, `Could not reach Gemini (${cause?.code ?? cause?.message ?? (e as Error).message})`);
		}
		const text = await response.text();
		if (response.ok) {
			let parsed: unknown;
			try {
				parsed = JSON.parse(text);
			} catch {
				throw new Error('Gemini answered with something that is not JSON');
			}
			console.log(`[gemini] picture: ${model}, ${format}, ${(text.length / 1.37 / 1024).toFixed(0)} KB`);
			return parseImageResponse(parsed);
		}
		if ((response.status === 429 || response.status >= 500) && attempt < 1) {
			await new Promise((resolve) => setTimeout(resolve, 2000));
			continue;
		}
		throw new GeminiError(response.status, imageErrorText(response.status, text, model));
	}
}
