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
		description: 'Secret that signs upload and capture-file links, so they survive a restart. Unset: a secret per process. It no longer opens any MCP endpoint: each brand has its own keys'
	},
	ADMIN_EMAILS: {
		schema: optional,
		description: 'Our team (admins across all brands): email:+phone pairs, comma-separated. The code for their second factor goes to that phone'
	},
	VONAGE_API_KEY: {
		schema: optional,
		description: 'Vonage API key, for the one-time codes admins need to sign in. Unset: admins cannot sign in'
	},
	VONAGE_API_SECRET: {
		schema: optional,
		description: 'Vonage API secret, with VONAGE_API_KEY'
	},
	VONAGE_CHANNEL: {
		schema: optional,
		description: 'How the code is sent: sms (default), whatsapp or email'
	},
	VONAGE_WHATSAPP_FROM: {
		schema: optional,
		description: 'The WhatsApp sender number Vonage sends from, needed when VONAGE_CHANNEL is whatsapp'
	},
	TEST_SESSION: {
		schema: optional,
		description: 'Tests only, never on a host: a request with the cookie bbh_test=<this value> counts as an admin. Set by scripts/with-server.mjs'
	},
	DEV_AUTH_BYPASS: {
		schema: optional,
		description: 'Local work only: 1 (or an email) makes `npm run dev` treat every visitor as an admin (dev@localhost), with no password or code. Ignored by a build. ?signedout=1 turns it off for one browser'
	},
	MAX_BRANDS_PER_ACCOUNT: {
		schema: optional,
		description: 'How many brands one customer may start (default 10). Admins are not limited'
	},
	ALLOW_TEST_SESSION: {
		schema: optional,
		description: 'Tests only, never on a host: 1 lets the production build honour TEST_SESSION (scripts/with-server.mjs --build sets it). Never set in the Dockerfile'
	},
	CAPTURE_ALLOW_LOCAL: {
		schema: optional,
		description: 'Tests only, never on a server customers use: 1 lets a capture open loopback on the ports of its own start and guideline addresses (the local fixture site); a list of ports (4173,4174) opens exactly those. Other private addresses stay closed. Off: only public addresses'
	},
	CHROMIUM_PATH: {
		schema: optional,
		description: "Chromium to use when Playwright's own is not installed. Defaults to /opt/pw-browsers/chromium (the cloud sandbox); the Docker image has Playwright's"
	},
	VONAGE_BASE_URL: {
		schema: optional,
		description: 'Address of the Vonage Verify v2 API. Defaults to https://api.nexmo.com/v2/verify; set only to try a stand-in'
	}
});
