// The addresses the team page hands out: the brand's own, and its two MCP endpoints.
import { describe, expect, it } from 'vitest';
import { brandAddress, mcpAddresses } from './addresses.ts';

describe('brand addresses', () => {
	it('puts the brand under /b/<slug>, with or without a slash after the origin', () => {
		expect(brandAddress('https://studio.example', 'halde')).toBe('https://studio.example/b/halde');
		expect(brandAddress('https://studio.example/', 'halde')).toBe('https://studio.example/b/halde');
	});

	it('gives the edit key the plain endpoint and the build key the /build one', () => {
		expect(mcpAddresses('http://localhost:5173', 'halde', { edit: 'E'.repeat(32), build: 'B_b-'.repeat(8) })).toEqual({
			edit: `http://localhost:5173/b/halde/mcp/${'E'.repeat(32)}`,
			build: `http://localhost:5173/b/halde/mcp/${'B_b-'.repeat(8)}/build`
		});
	});
});
