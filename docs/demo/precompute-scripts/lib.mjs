import { act as act0, asFetch, json, studioState as state0, BASE_URL, AUTH_COOKIE } from '/home/user/bbh/scripts/lib/as.mjs';
export { asFetch, json, BASE_URL, AUTH_COOKIE };
export const BRANDS = [
	{ slug: 'atreum', name: 'Atreum', url: 'https://atreum.de' },
	{ slug: 'code', name: 'CODE', url: 'https://code.berlin/en' },
	{ slug: 'reson8', name: 'Reson8', url: 'https://reson8.dev' }
];
export const brandOf = (slug) => `${BASE_URL}/b/${slug}`;
export const act = (slug, tool, input = {}) => act0(tool, input, { brand: brandOf(slug) });
export const state = (slug) => state0({ brand: brandOf(slug) });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
