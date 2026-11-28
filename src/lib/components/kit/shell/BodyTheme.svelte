<script lang="ts">
	import type { Mode } from '#lib/components/brand/kit.ts';
	import { themeVars, type Look } from '#lib/theme.ts';
	import { fileFaces } from './nav.ts';

	/**
	 * Puts the brand on `<body>` itself, for as long as a kit page is open. Menus, dialogs, popovers
	 * and toasts are opened at the end of `<body>`, outside the element the layout themes, so
	 * without this they would come up in the neutral default look. It also gives the page behind
	 * an overscroll the brand's background, and the scrollbars the mode.
	 *
	 * And it loads the faces that come from the brand's own files with the `FontFace` API (never as
	 * CSS text built from stored values), since the Google stylesheet cannot serve them.
	 *
	 * What was on `<body>` before is put back when the kit is left. Renders nothing.
	 */
	let { look, mode }: { look: Look; mode: Mode } = $props();

	function bodyVars(): Record<string, string> {
		const vars = themeVars(look, mode);
		// As in `Theme`: `none` would take the focus ring down with it in Tailwind's shadow list.
		for (const name of ['--shadow-sm', '--shadow-md', '--shadow-lg']) if (vars[name] === 'none') vars[name] = '0 0 #0000';
		return vars;
	}

	$effect(() => {
		const body = document.body;
		const vars = bodyVars();
		const before = Object.keys(vars).map((name) => [name, body.style.getPropertyValue(name)] as const);
		const scheme = body.style.colorScheme;
		const wasDark = body.classList.contains('dark');
		for (const [name, value] of Object.entries(vars)) body.style.setProperty(name, value);
		body.style.colorScheme = mode;
		body.classList.toggle('dark', mode === 'dark');
		return () => {
			for (const [name, value] of before) {
				if (value) body.style.setProperty(name, value);
				else body.style.removeProperty(name);
			}
			body.style.colorScheme = scheme;
			body.classList.toggle('dark', wasDark);
		};
	});

	$effect(() => {
		const added: FontFace[] = [];
		for (const file of fileFaces(look)) {
			try {
				const face = new FontFace(file.family, `url(${JSON.stringify(file.url)})`, { weight: file.weight, style: file.style, display: 'swap' });
				document.fonts.add(face);
				added.push(face);
				// A file that cannot be had leaves the fallback in place; nothing to tell the reader.
				face.load().catch(() => undefined);
			} catch {
				// A descriptor the browser does not take (a malformed weight range): skip that file.
			}
		}
		return () => {
			for (const face of added) document.fonts.delete(face);
		};
	});
</script>
