import { MODES, headline, type BrandTokens, type Mode } from './model.ts';
import type { Rgba, ShadowLayer } from './values.ts';

/**
 * The brand in the Design Tokens Community Group format, version 2025.10 (designtokens.org):
 * `tokens.json` is a token file with everything, its colours and shadows in light mode;
 * `tokens.dark.json` holds the same colours and shadows for dark mode at the same paths, to lay
 * over it; `tokens.resolver.json` is the format's own way of saying "light or dark" (the
 * Resolver module), with the base file as a set and the two modes as contexts of one modifier.
 *
 * Colours are written as the format's colour objects in OKLCH, the space the theme is made in,
 * with the sRGB `hex` the format allows as a fallback. Lengths are `px` (the format knows px and
 * rem only), times `ms`, curves four numbers.
 */

type Json = Record<string, unknown>;

export const DTCG_VERSION = '2025.10';

const colorValue = (c: Rgba) => ({
	colorSpace: 'oklch',
	components: c.oklch,
	...(c.alpha < 1 ? { alpha: c.alpha } : {}),
	hex: c.hex
});

const px = (value: number) => ({ value, unit: 'px' });

/** A shadow layer as the format's shadow object. */
const layerValue = (layer: ShadowLayer) => ({
	color: colorValue(layer.color),
	offsetX: px(layer.x),
	offsetY: px(layer.y),
	blur: px(layer.blur),
	spread: px(layer.spread),
	...(layer.inset ? { inset: true } : {})
});

/** No shadow: the format has no "none", so a shadow of no size in a transparent colour. */
const NO_SHADOW = {
	color: { colorSpace: 'srgb', components: [0, 0, 0], alpha: 0, hex: '#000000' },
	offsetX: px(0),
	offsetY: px(0),
	blur: px(0),
	spread: px(0)
};

/** The parts that differ between light and dark: the colours and the shadows drawn in them. */
function modeGroups(tokens: BrandTokens, mode: Mode): Json {
	const other = mode === 'light' ? 'dark' : 'light';
	return {
		color: {
			$type: 'color',
			$description: `The colour roles of the shadcn/ui theme, ${mode} mode. ${tokens.about.colors}`,
			...Object.fromEntries(
				tokens.colors.map((c) => [
					c.token,
					{
						$value: colorValue(c[mode]),
						$description: `${c.description} In ${other} mode: ${c[other].hex}.`
					}
				])
			)
		},
		shadow: {
			$type: 'shadow',
			$description: `Elevation, ${mode} mode. ${tokens.about.surface}`,
			...Object.fromEntries(
				tokens.shadows.map((s) => [
					s.size,
					{ $value: s[mode].length ? s[mode].map(layerValue) : NO_SHADOW, $description: s.description }
				])
			)
		}
	};
}

/** `tokens.json`: every token of the brand, colours and shadows in light mode. */
export function dtcgTokens(tokens: BrandTokens): Json {
	const light = modeGroups(tokens, 'light');
	const fontGroup = (key: 'family' | 'weight') =>
		Object.fromEntries(
			tokens.fonts.map((font) => [
				font.role,
				key === 'family'
					? { $value: font.stack, $description: `The ${font.role} face, ${font.face.family}: loads from ${font.loads}.` }
					: { $value: font.weight, $description: `The weight ${font.role === 'heading' ? 'headings are' : `${font.role} text is`} set in.` }
			])
		);
	return {
		$description: [
			...headline(tokens, `design tokens (Design Tokens Community Group format ${DTCG_VERSION}).`),
			'Colours and shadows are the light mode; tokens.dark.json has dark mode at the same paths, and tokens.resolver.json combines the two.'
		].join(' '),
		...light,
		font: {
			$description: tokens.about.fonts,
			family: { $type: 'fontFamily', ...fontGroup('family') },
			weight: { $type: 'fontWeight', ...fontGroup('weight') }
		},
		radius: {
			$type: 'dimension',
			$description: tokens.radius.description,
			...Object.fromEntries(
				tokens.radius.steps.map((step) => [
					step.name,
					{ $value: px(step.px), $description: step.factor === 1 ? 'The base radius: cards, dialogs.' : `${step.factor} times the base radius.` }
				])
			),
			...(tokens.radius.button ? { button: { $value: px(tokens.radius.button.px), $description: 'The radius of buttons, set apart from the other corners.' } } : {})
		},
		border: {
			width: { $type: 'dimension', $value: px(tokens.border.px), $description: tokens.border.description }
		},
		duration: {
			$type: 'duration',
			standard: { $value: { value: tokens.motion.ms, unit: 'ms' }, $description: `How long a transition takes. ${tokens.motion.description}` },
			...(tokens.motion.entrance
				? { entrance: { $value: { value: tokens.motion.entrance.ms, unit: 'ms' }, $description: 'How long something takes to appear as a page opens or scrolls into view.' } }
				: {})
		},
		easing: {
			$type: 'cubicBezier',
			standard: {
				$value: tokens.motion.curve,
				$description: tokens.motion.exact
					? `The curve of every transition: ${tokens.motion.easing}.`
					: `The brand's easing (${tokens.motion.easing}) is no curve; this is the nearest the format can hold.`
			},
			...(tokens.motion.entrance
				? {
						entrance: {
							$value: tokens.motion.entrance.curve,
							$description: tokens.motion.entrance.exact
								? `The curve of what appears: ${tokens.motion.entrance.easing}.`
								: `The brand's entrance easing (${tokens.motion.entrance.easing}) is no curve; this is the nearest the format can hold.`
						}
					}
				: {})
		},
		transition: {
			$type: 'transition',
			standard: {
				$value: { duration: '{duration.standard}', delay: { value: 0, unit: 'ms' }, timingFunction: '{easing.standard}' },
				$description: 'The transition of the brand: hover, open and close, switching.'
			},
			...(tokens.motion.entrance
				? {
						entrance: {
							$value: { duration: '{duration.entrance}', delay: { value: 0, unit: 'ms' }, timingFunction: '{easing.entrance}' },
							$description: 'How something appears as a page opens or scrolls into view.'
						}
					}
				: {})
		},
		typography: {
			$type: 'typography',
			$description: 'The text styles, as shadcn/ui sets them, in the brand’s faces.',
			...Object.fromEntries(
				tokens.text.map((style) => [
					style.id,
					{
						$value: {
							fontFamily: `{font.family.${style.role}}`,
							fontSize: px(style.size),
							fontWeight: style.weight,
							letterSpacing: px(style.letterSpacing),
							lineHeight: style.lineHeight
						},
						$description: `${style.name}: ${style.size} px${style.minSize ? `, ${style.minSize} px on a phone` : ''}.`
					}
				])
			)
		}
	};
}

/** `tokens.dark.json`: the dark mode's colours and shadows at the paths of `tokens.json`. */
export function dtcgDark(tokens: BrandTokens): Json {
	return {
		$description: `${tokens.name}: the dark mode. Lay it over tokens.json (load both, this one second), or use tokens.resolver.json.`,
		...modeGroups(tokens, 'dark')
	};
}

/** `tokens.resolver.json`: the base file and the two modes, as the format's Resolver module writes them. */
export function dtcgResolver(tokens: BrandTokens): Json {
	return {
		$schema: `https://www.designtokens.org/schemas/${DTCG_VERSION}/resolver.json`,
		version: DTCG_VERSION,
		name: `${tokens.name} tokens`,
		description: `${tokens.name}'s design tokens in light and dark mode. Keep tokens.json next to this file; choose the mode with the input { "mode": "light" } or { "mode": "dark" }.`,
		sets: {
			base: { description: 'Every token of the brand; colours and shadows in light mode.', sources: [{ $ref: 'tokens.json' }] }
		},
		modifiers: {
			mode: {
				description: 'Light or dark mode: the colours and the shadows drawn in them.',
				default: 'light',
				contexts: Object.fromEntries(MODES.map((mode) => [mode, [modeGroups(tokens, mode)]]))
			}
		},
		resolutionOrder: [{ $ref: '#/sets/base' }, { $ref: '#/modifiers/mode' }]
	};
}
