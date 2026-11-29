// Generating a fresh brand's first pictures: the request, the answer as Gemini sent it in the cloud
// session (recorded, the picture's base64 cut short), refusals, and which brand may have pictures.
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Draft } from '#lib/brand.ts';

const env = vi.hoisted(() => ({ GEMINI_API_KEY: 'test' as string | undefined, GEMINI_IMAGE_MODEL: undefined as string | undefined }));
vi.mock('$app/env/private', () => ({
	get GEMINI_API_KEY() {
		return env.GEMINI_API_KEY;
	},
	get GEMINI_IMAGE_MODEL() {
		return env.GEMINI_IMAGE_MODEL;
	},
	ANTHROPIC_API_KEY: undefined,
	GEMINI_MODEL: undefined,
	DATA_DIR: undefined
}));

const { imageRequest, parseImageResponse, pictureType, imageErrorText, makePicture, PictureRefused, imageModel } = await import('./gemini.ts');
const { whyNot, picturePrompt, defaultSubjects, formatOf, subjectOf, pictureName, fileName, lower, SAFE_LINE } = await import('./index.ts');

const halde = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

/** gemini-3-pro-image-preview, 3:2, November 2026: the answer with its base64 cut to the first 48 bytes of the JPEG. */
const RECORDED_OK = { data: [{ b64_json: '/9j/4AAQSkZJRgABAQEBLAEsAAD/6zpISlAAAQAAAAEAADo+anVtYgAAAB5qdW1k' }], model: 'gemini-3-pro-image-preview' };
/** The same model declining a prompt it will not draw: HTTP 200, and no `data` at all. */
const RECORDED_REFUSAL = { model: 'gemini-3-pro-image-preview' };
/** HTTP 404 for an image model the OpenAI-compatible endpoint does not route to Gemini. */
const RECORDED_404 = JSON.stringify({
	error: {
		code: 404,
		message:
			'models/gemini-3.1-flash-image is not found for API version v1main, or is not supported for predict. Call ModelService.ListModels to see the list of available models and their supported methods.',
		status: 'NOT_FOUND'
	}
});
/** HTTP 400 for an aspect ratio the model does not take. */
const RECORDED_400 = JSON.stringify({
	error: {
		code: 400,
		message:
			"* GenerateContentRequest.generation_config.image_config.aspect_ratio: aspect_ratio must be one of '1:1', '1:4', '1:8', '2:3', '3:2', '3:4', '4:1', '4:3', '4:5', '5:4', '8:1', '9:16', '16:9', or '21:9'.\n",
		status: 'INVALID_ARGUMENT'
	}
});

beforeEach(() => {
	env.GEMINI_API_KEY = 'test';
	env.GEMINI_IMAGE_MODEL = undefined;
});

describe('the request', () => {
	it('asks the images endpoint for one picture as base64, in the format given', () => {
		expect(imageRequest('a hammer', '4:5')).toEqual({
			model: 'gemini-3-pro-image-preview',
			prompt: 'a hammer',
			n: 1,
			response_format: 'b64_json',
			aspect_ratio: '4:5'
		});
	});

	it('takes the model from GEMINI_IMAGE_MODEL', () => {
		env.GEMINI_IMAGE_MODEL = ' gemini-2.5-flash-image ';
		expect(imageModel()).toBe('gemini-2.5-flash-image');
		expect(imageRequest('x', '1:1').model).toBe('gemini-2.5-flash-image');
	});
});

describe('the answer', () => {
	it('reads the recorded picture and tells its type from the bytes', () => {
		const picture = parseImageResponse(RECORDED_OK);
		expect(picture.type).toBe('image/jpeg');
		expect(picture.extension).toBe('jpg');
		expect([...picture.bytes.slice(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
	});

	it('takes a refusal (no data) as a refusal in plain words', () => {
		expect(() => parseImageResponse(RECORDED_REFUSAL)).toThrow(PictureRefused);
		expect(() => parseImageResponse({ data: [] })).toThrow(/declined/);
		expect(() => parseImageResponse({ data: [{ url: 'https://x/y.png' }] })).toThrow(/declined/);
	});

	it('keeps nothing that is not a picture, whatever it is called', () => {
		const html = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
		expect(() => parseImageResponse({ data: [{ b64_json: html }] })).toThrow(/not a JPEG, PNG or WebP/);
		const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64');
		expect(() => parseImageResponse({ data: [{ b64_json: svg }] })).toThrow(/not a JPEG/);
	});

	it('knows PNG and WebP by their bytes', () => {
		expect(pictureType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('image/png');
		expect(pictureType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]))).toBe('image/webp');
		expect(pictureType(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toBeUndefined();
	});

	it('refuses a picture that is far too big before decoding it', () => {
		expect(() => parseImageResponse({ data: [{ b64_json: 'A'.repeat(21 * 1024 * 1024) }] })).toThrow(/over 15 MB/);
	});

	it('says what to set for a model the endpoint does not serve, and passes Google\'s first sentence on otherwise', () => {
		expect(imageErrorText(404, RECORDED_404, 'gemini-3.1-flash-image')).toMatch(/does not answer.*Set GEMINI_IMAGE_MODEL to gemini-3-pro-image-preview/);
		expect(imageErrorText(400, RECORDED_400, 'x')).toMatch(/^Gemini 400: .*aspect_ratio must be one of/);
		expect(imageErrorText(401, '{}', 'x')).toBe('The Gemini API key is missing or invalid');
	});
});

describe('against a stand-in', () => {
	let server: Server;
	const seen: { url: string; auth: string; body: Record<string, unknown> }[] = [];
	let reply: { status: number; body: string } = { status: 200, body: JSON.stringify(RECORDED_OK) };
	beforeAll(async () => {
		server = createServer((request, response) => {
			let body = '';
			request.on('data', (chunk) => (body += chunk));
			request.on('end', () => {
				seen.push({ url: request.url ?? '', auth: String(request.headers.authorization), body: JSON.parse(body) });
				response.writeHead(reply.status, { 'content-type': 'application/json' }).end(reply.body);
			});
		});
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
		process.env.GEMINI_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1beta/openai`;
	});
	afterAll(() => {
		delete process.env.GEMINI_BASE_URL;
		server.close();
	});

	it('posts to images/generations with the key and answers the picture', async () => {
		reply = { status: 200, body: JSON.stringify(RECORDED_OK) };
		const picture = await makePicture('a hammer', '3:2');
		expect(picture.type).toBe('image/jpeg');
		expect(seen.at(-1)).toMatchObject({ url: '/v1beta/openai/images/generations', auth: 'Bearer test', body: { aspect_ratio: '3:2', n: 1 } });
	});

	it('reports a refusal and a model that does not answer', async () => {
		reply = { status: 200, body: JSON.stringify(RECORDED_REFUSAL) };
		await expect(makePicture('x', '1:1')).rejects.toThrow(PictureRefused);
		reply = { status: 404, body: RECORDED_404 };
		await expect(makePicture('x', '1:1')).rejects.toThrow(/does not answer on Gemini/);
	});
});

describe('which brand may have pictures generated', () => {
	it('a fresh brand with its imagery decided may', () => {
		expect(whyNot(halde(), true)).toBeUndefined();
		const old = halde();
		delete old.path;
		expect(whyNot(old, true)).toBeUndefined();
	});

	it('a brand that exists never may, even with a key and imagery', () => {
		expect(whyNot({ ...halde(), path: 'existing' }, true)).toMatch(/already exists.*must not end up next to generated pictures/);
	});

	it('not before the imagery is decided, not without a brand, not without a Gemini key', () => {
		const draft = halde();
		delete draft.chosen.imagery;
		expect(whyNot(draft, true)).toMatch(/imagery style is not decided/);
		expect(whyNot(undefined, true)).toMatch(/No brand/);
		expect(whyNot(halde(), false)).toMatch(/no Gemini key \(GEMINI_API_KEY\)/);
		env.GEMINI_API_KEY = '';
		expect(whyNot(halde())).toMatch(/no Gemini key/);
	});
});

describe('the prompt', () => {
	it('is the subject, the brand\'s own image prompt with its colours and mood, and what never belongs', () => {
		const prompt = picturePrompt(halde(), 'A worn hammer drill with its service tag.', '3:2');
		expect(prompt).toContain('Subject: A worn hammer drill with its service tag. The style: Studio photographs of single used tools');
		expect(prompt).toContain('No text, lettering, logos or watermarks');
		expect(prompt).toContain('Aspect ratio 3:2.');
		expect(prompt).toContain('The mood is down-to-earth');
		expect(prompt.endsWith(SAFE_LINE)).toBe(true);
		expect(formatOf(prompt)).toBe('3:2');
		expect(subjectOf(prompt)).toBe('A worn hammer drill with its service tag');
		expect(formatOf(`${prompt} Change: closer.`)).toBe('3:2');
	});

	it('finds subjects in the strategy when none are given', () => {
		const subjects = defaultSubjects(halde(), 4);
		expect(subjects).toHaveLength(4);
		expect(subjects[0]).toContain('one clear picture: Halde rents serviced professional power tools');
		expect(subjects[2]).toContain('small trade businesses of one to ten people');
		expect(defaultSubjects(halde(), 2)).toHaveLength(2);
	});

	it('names the picture and its file after the subject', () => {
		expect(pictureName('a worn hammer drill')).toBe('A worn hammer drill');
		expect(pictureName('What Halde is about, as one clear picture: Halde rents serviced tools by the month')).toBe('Halde rents serviced tools by the month');
		expect(pictureName('x '.repeat(80)).length).toBeLessThanOrEqual(61);
		expect(fileName('A worn hammer drill, with tag!', 'jpg')).toBe('a-worn-hammer-drill-with-tag.jpg');
		expect(fileName('…', 'png')).toBe('picture.png');
	});
});

describe('closing fixes', () => {
	it('asks for one single frame, never a collage', () => {
		expect(SAFE_LINE).toMatch(/One single photograph, one moment, one frame: no collage, grid, split screen or panels\./);
	});
	it('keeps an initialism when it runs a name on in a sentence', () => {
		expect(lower('UK parents of young children')).toBe('UK parents of young children');
		expect(lower('Trade businesses')).toBe('trade businesses');
		expect(lower('Ärzte')).toBe('ärzte');
		const draft = halde();
		draft.strategy.audience = 'UK parents who want fizzy drinks without sugar.';
		expect(defaultSubjects(draft, 3)[2]).toContain('of UK parents');
	});
});
