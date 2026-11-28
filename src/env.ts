import { defineEnvVars } from '@sveltejs/kit/env';

// All three are optional at startup: a missing key only breaks the provider that needs it.
const optional = (value: string | undefined) => value;

export const variables = defineEnvVars({
	GEMINI_API_KEY: {
		schema: optional,
		description: 'Google AI Studio key: agent brain and raster logo concepts'
	},
	GRADIUM_API_KEY: {
		schema: optional,
		description: 'Gradium key: speech-to-text and text-to-speech'
	},
	ESPRESSO_API_KEY: {
		schema: optional,
		description: 'F13 Espresso key: SVG logo marks (expires after 48 hours)'
	}
});
