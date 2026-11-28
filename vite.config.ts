import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		// Tailwind only produces a stylesheet where one imports it: `src/app.css`, loaded under /brand.
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// A long-running Node server: the brand lives in files and a logo can take minutes.
			adapter: adapter(),

			// Every page carries its CSS in a <style> block instead of linking to it, so the pages under
			// /brand/standalone are complete documents that work as an artifact, away from this server.
			inlineStyleThreshold: Infinity
		})
	]
});
