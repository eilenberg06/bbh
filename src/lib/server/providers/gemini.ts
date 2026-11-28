import { GoogleGenAI } from '@google/genai';
import { GEMINI_API_KEY } from '$app/env/private';

const MODEL = 'gemini-nano-banana-2.1';

/** Full logo concept as a raster image. Returns a data URL. */
export async function geminiLogo(prompt: string): Promise<string> {
	const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
	const result = await ai.interactions.create({
		model: MODEL,
		input: prompt,
		response_format: { type: 'image', aspect_ratio: '1:1', image_size: '1K' }
	});
	const image = result.output_image;
	if (!image?.data) throw new Error('Gemini returned no image');
	return `data:${image.mime_type ?? 'image/png'};base64,${image.data}`;
}
