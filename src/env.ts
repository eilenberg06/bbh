import { defineEnvVars } from '@sveltejs/kit/env';

// All are optional at startup: a missing key only breaks the provider that needs it.
const optional = (value: string | undefined) => value;

export const variables = defineEnvVars({
	ANTHROPIC_API_KEY: {
		schema: optional,
		description: 'Anthropic key: the agent brain (Claude)'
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
