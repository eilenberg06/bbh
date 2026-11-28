import { defineEnvVars } from '@sveltejs/kit/env';

// All are optional at startup: a missing key only breaks the provider that needs it.
const optional = (value: string | undefined) => value;

export const variables = defineEnvVars({
	ANTHROPIC_API_KEY: {
		schema: optional,
		description: 'Anthropic key: the agent brain (Claude)'
	},
	GEMINI_API_KEY: {
		schema: optional,
		description: 'Gemini key: the model behind the studio agent and the reading of sources. Wins over the Anthropic key when both are set'
	},
	GEMINI_MODEL: {
		schema: optional,
		description: 'Gemini model id. Defaults to gemini-4-neon'
	},
	GEMINI_BASE_URL: {
		schema: optional,
		description: "Where Gemini is reached, for a stand-in in tests. Defaults to Google's OpenAI-compatible endpoint"
	},
	GEMINI_IMAGE_MODEL: {
		schema: optional,
		description: 'Gemini image model for the first pictures of a brand from an idea. Defaults to gemini-3-pro-image-preview'
	},
	GRADIUM_API_KEY: {
		schema: optional,
		description: 'Gradium key: speech-to-text and text-to-speech'
	},
	ESPRESSO_API_KEY: {
		schema: optional,
		description: 'F13 Espresso key: SVG logo marks (expires after 48 hours)'
	},
	DATA_DIR: {
		schema: optional,
		description: 'Folder for the brand and its logos. Defaults to ./data; on a host, a disk that survives deployments'
	},
	MCP_KEY: {
		schema: optional,
		description: 'Secret that opens the MCP endpoint from anywhere, as /mcp/<key>. Unset: localhost only'
	}
});
