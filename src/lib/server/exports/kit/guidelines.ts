import { STRATEGY_FIELDS, type Draft } from '#lib/brand.ts';
import { colourSheet, type Formats } from '#lib/components/kit/colors/sheet.ts';
import { clearSpace, minimum, type Measure } from '#lib/components/kit/logos/geometry.ts';
import { ANIMATED, KNOWN, versionsOf } from '#lib/components/kit/logos/versions.ts';
import { briefText, imagePrompt, mediaOf, photoBrief } from '#lib/components/kit/media/media.ts';
import { ENTRANCE_NOTE, REDUCED_CSS, snippetsOf } from '#lib/components/kit/media/motion.ts';
import { longDate } from '#lib/components/kit/shell/nav.ts';
import { ROLE_NAMES, facesOf, loadsFrom, stackOf, weightName } from '#lib/components/kit/typography/faces.ts';
import { typeRules } from '#lib/components/kit/typography/rules.ts';
import { fontSize, typeScale } from '#lib/components/kit/typography/scale.ts';
import { STRATEGY_NAMES, answered, materialTexts, ruleParts, voiceBrief, whereFrom, wordLists } from '#lib/components/kit/words/words.ts';
import { EXPORT_GROUPS, EXPORT_GROUP_NAMES, publicReason, type ExportEntry } from '#lib/exports.ts';
import type { Source } from '#lib/intake.ts';
import { lookOf } from '#lib/theme.ts';
import { brandUrl } from '../../links.ts';

/**
 * `brand-guidelines.md`: the whole brand as a written guideline, in the order of the printed kit
 * (story, logo, colours, typography, voice, imagery, motion, files). It is made from the same
 * helpers the kit's pages use, so a value written here is the one shown there. Only what is
 * decided is written down; what is not says so in its place. Addresses are absolute, so the file
 * can travel on its own.
 */

/** The chosen logo, as far as the guideline talks about it. */
export type GuidelineLogo = {
	/** What the drawing shows. */
	subject?: string;
	/** The idea it was drawn from, in a line. */
	pitch?: string;
	stylised?: boolean;
	/** The approved animation's movement, in words. */
	motion?: string;
	measure: Measure | null;
};

export type GuidelineInput = {
	draft: Draft;
	sources: Source[];
	/** Every export, as `listExports` gives them. */
	exports: ExportEntry[];
	origin: string;
	/** Undefined while no logo is chosen or its drawing is gone. */
	logo?: GuidelineLogo;
	/** ISO date the text is as of: the day it was published, or today for a draft. */
	asOf: string;
	/** True when every gate is passed. */
	complete: boolean;
};

/** A table cell: one line, no pipe that would end it. */
const cell = (text: string | number) => String(text).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

const table = (head: string[], rows: (string | number)[][]) =>
	[`| ${head.map(cell).join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`)].join('\n');

/** Code in a fence that its own text cannot close. */
const fence = (code: string, language = '') => {
	const ticks = '`'.repeat(Math.max(3, ...[...code.matchAll(/`+/g)].map((match) => match[0].length + 1)));
	return `${ticks}${language}\n${code.replace(/\t/g, '  ')}\n${ticks}`;
};

const NOT_YET = (what: string, verb: 'is' | 'are' = 'is') => `_${what} ${verb} not decided yet._`;

const list = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** The guideline as Markdown. */
export function guidelinesMarkdown(input: GuidelineInput): string {
	const { draft, sources, exports, origin } = input;
	const look = lookOf(draft);
	const date = longDate(draft.published?.at ?? input.asOf);
	const out: string[] = [];
	const add = (...lines: string[]) => out.push(...lines, '');

	add(`# ${draft.name} brand guidelines`);
	add(
		draft.published
			? `Published ${date}.`
			: `Draft as of ${date}.${input.complete ? '' : ' Not every part is decided yet; what is open says so where it belongs.'}`,
		'',
		`The same guidelines online, with every file to download: ${brandUrl(origin, '/kit')}`
	);
	add(
		'## Contents',
		'',
		['Story', 'Logo', 'Colours', 'Typography', 'Voice', 'Imagery', 'Motion', 'Files']
			.map((title, i) => `${i + 1}. [${title}](#${i + 1}-${title.toLowerCase()})`)
			.join('\n')
	);

	story(add, input);
	logo(add, input);
	colours(add, draft, sources);
	typography(add, input);
	voice(add, draft, sources);
	imagery(add, draft, sources, origin);
	motion(add, draft, look.motion);
	files(add, exports, origin);

	return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

type Add = (...lines: string[]) => void;

function story(add: Add, { draft, sources }: GuidelineInput) {
	const s = draft.strategy;
	add('## 1. Story', '', `Why ${draft.name} exists, whom it serves, who stands next to it, and the values everything else follows from.`);
	if (!answered(s).length) add(NOT_YET('The strategy'));
	else {
		const from = whereFrom(draft.origins?.strategy, sources);
		if (from) add(`_${from}_`);
		for (const field of ['purpose', 'mission', 'vision', 'audience', 'positioning'] as const)
			add(`### ${STRATEGY_NAMES[field]}`, '', s[field] || '_Not written yet._');
		if (s.competitors?.length)
			add(
				'### Next to whom',
				'',
				table(
					['Competitor', 'Known by', 'How it differs'],
					s.competitors.map((c) => [c.name, c.colors || '', c.note || ''])
				)
			);
		add('### Personality', '', s.personality?.length ? s.personality.join(', ') : '_Not written yet._');
	}
	const values = draft.chosen.values ?? [];
	add(
		'### Values',
		'',
		values.length
			? table(
					['Value', 'What it means', 'Keywords'],
					values.map((v) => [v.value, v.meaning, v.keywords.join(', ')])
				)
			: NOT_YET('The values', 'are')
	);
	const open = STRATEGY_FIELDS.filter((field) => !answered(s).includes(field));
	if (open.length && open.length < STRATEGY_FIELDS.length)
		add(`_Still open: ${list(open.map((field) => STRATEGY_NAMES[field].toLowerCase()))}._`);
}

function logo(add: Add, { draft, exports, origin, logo }: GuidelineInput) {
	add('## 2. Logo', '', `The ${draft.name} logo, its versions, the space it needs, the smallest size it holds up at, and what never to do with it.`);
	const master = exports.find((entry) => entry.file === 'logo.svg' && !entry.unavailable);
	if (!logo || !master) {
		add(draft.chosen.logo === undefined ? NOT_YET('The logo') : `_Logo ${draft.chosen.logo} is chosen, but its drawing is no longer stored._`);
		return;
	}
	add(`![${draft.name} logo](${brandUrl(origin, master.href)})`);
	const captured = draft.origins?.logo && draft.origins.logo.from !== 'generated';
	add(
		'### The idea behind it',
		'',
		captured
			? `The logo ${draft.name} already uses, taken from its own material.${draft.origins?.logo?.note ? ` ${draft.origins.logo.note}` : ''}`
			: [
					logo.pitch ? `**${logo.pitch}.**` : '',
					logo.stylised
						? `A flat geometric mark of ${logo.subject}, designed in the brand's colours with few shapes, so it reads at the size of a browser tab.`
						: `A drawing of ${logo.subject}: one real thing everyone recognises, set beside the name ${draft.name}.`
				]
					.filter(Boolean)
					.join(' ')
	);
	const versions = versionsOf(exports);
	add(
		'### Every version',
		'',
		table(
			['File', 'For', 'Size'],
			versions.map((version) => [`[${version.file}](${brandUrl(origin, version.href)})`, KNOWN[version.file]?.use ?? version.what, version.size ?? 'any'])
		)
	);
	const box = logo.measure?.box;
	const x = box ? Math.round(clearSpace(box).x) : undefined;
	add(
		'### Clear space',
		'',
		box
			? `Keep a band of x free on every side: x is a quarter of the logo's ${box.width >= box.height ? 'height' : 'width'}, measured from the drawing itself (${x} units of the file). Nothing enters it: no text, no edge, no other logo.`
			: "Keep a band of x free on every side: x is a quarter of the logo's shorter side. Nothing enters it: no text, no edge, no other logo."
	);
	const smallest = minimum(box ?? { x: 0, y: 0, width: 1, height: 1 });
	add('### Smallest size', '', `Never smaller than ${smallest.screen} pixels wide on screen, or ${smallest.print} mm wide in print.`);
	add(
		'### What not to do',
		'',
		[
			'- Do not stretch or squash it: scale it only with its proportions locked.',
			'- Do not recolour it: use the versions that exist (full colour, black, white).',
			'- Do not crowd it: keep the clear space free of text and other shapes.',
			'- Do not tilt or turn it: it always stands upright.',
			'- Do not fade it or lose it in the ground: put it on a ground it stands out on, at full strength.'
		].join('\n')
	);
	const animated = exports.find((entry) => entry.file === ANIMATED && !entry.unavailable);
	if (animated)
		add(
			'### In motion',
			'',
			`${logo.motion ? `${logo.motion}. ` : ''}[${ANIMATED}](${brandUrl(origin, animated.href)}) is an SVG with its animation inside, for the places where the logo greets someone, once. Everywhere else, the still logo.`
		);
}

const values = (f: Formats) => [f.hex, f.rgb, f.hsl, f.oklch, f.cmyk];

function colours(add: Add, draft: Draft, sources: Source[]) {
	const sheet = colourSheet(draft, sources);
	add('## 3. Colours');
	if (!sheet) {
		add(NOT_YET('The colour palette'));
		return;
	}
	if (sheet.title) add(`**${sheet.title}.** ${publicReason(sheet.reason)}`.trim());
	if (draft.chosen.colors?.ownMode === 'dark') add(`${draft.name} is dark first: its own pages are dark, and the dark colours below are the ones it is seen in.`);
	add(
		'### The brand colours',
		'',
		table(
			['Colour', 'Token', 'Role', 'HEX', 'RGB', 'HSL', 'OKLCH', 'CMYK (approx.)', 'In dark mode'],
			sheet.brand.map((c) => [c.name, `--${c.token}`, c.role, ...values(c.light), c.dark.hex])
		),
		'',
		"CMYK is an approximation, worked out from the screen colour without a colour profile. For print, work from the HEX value (or a Pantone match the printer chooses) and ask for a proof."
	);
	add('### Every role, light and dark', '');
	for (const group of sheet.roles)
		add(
			`#### ${group.title}`,
			'',
			table(
				['Token', 'What it is for', 'Light', 'Dark'],
				group.roles.map((role) => [`--${role.token}`, role.what, `${role.light.hex} (${role.light.oklch})`, `${role.dark.hex} (${role.dark.oklch})`])
			)
		);
	add(
		'### Text on backgrounds',
		'',
		'Measured the WCAG 2 way: 4.5 to 1 for any text (AA), 7 to 1 for AAA, 3 to 1 is enough only for large text and shapes.',
		'',
		table(
			['Use', 'Text on', 'Light', 'Dark'],
			sheet.pairs.light.map((pair, i) => {
				const dark = sheet.pairs.dark[i];
				const level = (p: typeof pair) => `${p.ratio.toFixed(2)} : 1 (${p.level === 'large' ? 'large text only' : p.level === 'fail' ? 'too low' : p.level})`;
				return [pair.use, `${pair.text === 'white' ? 'white' : `--${pair.text}`} on --${pair.on}`, level(pair), dark ? level(dark) : ''];
			})
		)
	);
	add(
		'### Chart colours',
		'',
		'Five colours for data, in this order.',
		'',
		table(
			['Token', 'Light', 'Dark'],
			sheet.charts.light.map((chart, i) => [`--${chart.token}`, chart.formats.hex, sheet.charts.dark[i]?.formats.hex ?? ''])
		)
	);
	add(
		'### How much of each',
		'',
		'Roughly how much of a page each colour covers. The brand colour is strongest when it is rare.',
		'',
		table(
			['Share', 'Colour', 'Light', 'Dark'],
			sheet.shares.map((share) => [`${Math.round(share.share * 100)}%`, share.name, share.light, share.dark])
		)
	);
	add('### As CSS', '', fence(sheet.css, 'css'));
}

function typography(add: Add, { draft }: GuidelineInput) {
	const fonts = lookOf(draft).fonts;
	const scale = typeScale(fonts);
	add('## 4. Typography');
	if (!draft.chosen.fonts) add('_The typefaces are not decided yet: until they are, the theme uses the defaults below._');
	add('### The typefaces');
	for (const { face, roles, vars } of facesOf(fonts))
		add(
			`#### ${face.family}`,
			'',
			`- For: ${roles.map((role) => ROLE_NAMES[role].toLowerCase()).join(', ')}`,
			`- Weights: ${face.weights.map((weight) => `${weight} ${weightName(weight)}`).join(', ')}`,
			`- Loads from: ${loadsFrom(face)}`,
			`- In the theme: ${vars.map((name) => `\`var(${name})\``).join(', ')}`,
			`- Stack with fallback: \`${stackOf(face)}\``
		);
	add(
		'### The scale',
		'',
		`Text at ${scale.base} px, headings stepping up by ${scale.ratio}, a ${scale.ratioName}. ${scale.reason} On phones headings step by ${scale.minRatio}.`,
		'',
		table(
			['Step', 'For', 'Face', 'Size', 'Line height', 'Weight', 'Letter spacing'],
			scale.steps.map((step) => [
				step.name,
				step.use,
				ROLE_NAMES[step.role],
				step.minPx === step.px ? `${step.px} px` : `${step.minPx} to ${step.px} px (\`${fontSize(step)}\`)`,
				step.lineHeight,
				step.weight,
				step.tracking ? `${step.tracking}em` : '0'
			])
		)
	);
	add('### Rules');
	for (const rule of typeRules(fonts, scale)) add(`- **${rule.title}.** ${rule.text}${rule.css ? ` \`${rule.css}\`` : ''}`);
}

function voice(add: Add, draft: Draft, sources: Source[]) {
	const chosen = draft.chosen.voice;
	add('## 5. Voice');
	if (!chosen) {
		add(NOT_YET('The voice'));
		return;
	}
	add(`${chosen.traits.map((trait) => trait.trait).join(', ')}. How ${draft.name} speaks, with lines to write by.`);
	add(
		'### In its own words',
		'',
		`> **${chosen.samples.headline}**`,
		'>',
		`> ${chosen.samples.body}`,
		'>',
		`> [${chosen.samples.button}]`
	);
	add('### Rules to write by');
	for (const { trait, description } of chosen.traits) {
		const { dos, donts } = ruleParts(description);
		add(`#### ${trait}`, '', ...dos.map((line) => `- Do: ${line}`), ...donts.map((line) => `- Don't: ${line}`));
	}
	const words = wordLists(materialTexts(draft, sources));
	if (words.use.length || words.avoid.length) {
		add('### Words');
		if (words.use.length) add('Use:', '', ...words.use.map((t) => `- **${t.word}**${t.instead ? ` (not ${t.instead})` : ''}: "${t.quote}" (${t.from})`));
		if (words.avoid.length) add('Avoid:', '', ...words.avoid.map((t) => `- **${t.word}**: "${t.quote}" (${t.from})`));
	}
	add('### Brief for writers and models', '', fence(voiceBrief(draft, words).trim(), 'md'));
}

function imagery(add: Add, draft: Draft, sources: Source[], origin: string) {
	add('## 6. Imagery');
	const chosen = draft.chosen.imagery;
	if (!chosen) add(NOT_YET('The imagery style'));
	else {
		add(`**${chosen.summary}**`);
		if (chosen.attributes.length) add('Every picture has:', '', ...chosen.attributes.map((a) => `- ${a}`));
		const prompt = imagePrompt(draft);
		if (prompt) add('### Prompt for an image model', '', fence(prompt));
		const brief = photoBrief(draft);
		if (brief) add('### Brief for a photographer', '', fence(briefText(draft.name, brief)));
	}
	const media = mediaOf(sources);
	if (media.length)
		add(
			"### The brand's own pictures and films",
			'',
			...media.slice(0, 60).map((item) => `- [${item.title}](${brandUrl(origin, item.src)})${item.kind === 'video' ? ' (film)' : ''}, from ${item.sourceName}`)
		);
}

function motion(add: Add, draft: Draft, chosen: ReturnType<typeof lookOf>['motion']) {
	add('## 7. Motion');
	if (!draft.chosen.motion) add('_The motion is not decided yet: these are the defaults until it is._');
	add(
		`**${chosen.title}.** ${chosen.note}`,
		'',
		`- Duration: \`${chosen.duration}\``,
		`- Easing: \`${chosen.easing}\``,
		...(chosen.entrance ? [`- Entrances: \`${chosen.entrance.duration}\` \`${chosen.entrance.easing}\`. ${ENTRANCE_NOTE}`] : []),
		'',
		'Use the one duration for everything small: a colour, a button, a switch, a menu. Something large or far (a sheet, a page) may take up to twice as long, on the same curve. Leaving is as quick as arriving, or quicker. Nothing waits for an animation to finish.'
	);
	add('### For other tools');
	for (const snippet of snippetsOf(chosen)) add(`#### ${snippet.label}`, '', snippet.note, '', fence(snippet.code));
	add(
		'### Reduced motion',
		'',
		"When a reader's system asks for less motion, nothing slides, grows or swings: things still change, but fade in place. The logo stands still.",
		'',
		fence(REDUCED_CSS, 'css')
	);
}

function files(add: Add, exports: ExportEntry[], origin: string) {
	add('## 8. Files', '', 'Every file the brand can be taken away as. The brand kit zip holds all that are available.');
	for (const group of EXPORT_GROUPS) {
		const entries = exports.filter((entry) => entry.group === group);
		if (!entries.length) continue;
		add(
			`### ${EXPORT_GROUP_NAMES[group]}`,
			'',
			...entries.map((entry) =>
				entry.unavailable
					? `- ${entry.file}: not available yet (${entry.unavailable})`
					: `- [${entry.file}](${brandUrl(origin, entry.href)}): ${entry.what}${entry.install ? ` Install: \`${entry.install.replace('{url}', brandUrl(origin, entry.href))}\`` : ''}`
			)
		);
	}
}
