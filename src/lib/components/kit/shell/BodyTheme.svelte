<script lang="ts">
	import type { Mode } from '#lib/components/brand/kit.ts';
	import { themeVars, type Look } from '#lib/theme.ts';

	/**
	 * Puts the brand on `<body>` itself, for as long as a kit page is open. Menus, dialogs, popovers
	 * and toasts are opened at the end of `<body>`, outside the element the layout themes, so
	 * without this they would come up in the neutral default look. It also gives the page behind
	 * an overscroll the brand's background, and the scrollbars the mode.
	 *
	 * The fonts are not loaded here: the layout loads them for the whole document, as `Chrome` does
	 * (Google's stylesheet, and `fontFaceCss` for the brand's own files, through `at()`).
	 *
	 * What was on `<body>` before is put back when the kit is left. Renders nothing.
	 */
	let { look, mode }: { look: Look; mode: Mode } = $props();

	function bodyVars(): Record<string, string> {
		const vars = themeVars(look, mode);
		// As in `Theme`: `none` would take the focus ring down with it in Tailwind's shadow list.
		for (const name of ['--shadow-sm', '--shadow-md', '--shadow-lg']) if (vars[name] === 'none') vars[name] = '0 0 #0000';
		// Buttons in menus, dialogs and sheets take the brand's button radius (see the kit's layout).
		if (look.roundness.buttonRadius) vars['--radius-button'] = look.roundness.buttonRadius;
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
</script>
