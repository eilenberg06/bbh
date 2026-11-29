import { MODES, type BrandTokens, type Mode } from './model.ts';
import type { ShadowLayer } from './values.ts';

/**
 * The brand for Tokens Studio for Figma, as the single JSON file the plugin loads and saves: one
 * key per token set (`global`, `light`, `dark`), `$themes` with a Light and a Dark theme in a
 * "Mode" group, and `$metadata.tokenSetOrder`. Tokens are written in the plugin's own form
 * (`value`, `type`, `description`), colours as hex because Figma paints in sRGB, sizes in px.
 * The plugin has no type for time, so duration and easing are `other`, carried as CSS.
 */

type Json = Record<string, unknown>;

const n = (value: number) => String(Math.round(value * 100) / 100);

/** Figma's style names for the numeric weights; the plugin matches a weight token against them. */
const WEIGHT: Record<number, string> = {
	100: 'Thin',
	200: 'ExtraLight',
	300: 'Light',
	400: 'Regular',
	500: 'Medium',
	600: 'SemiBold',
	700: 'Bold',
	800: 'ExtraBold',
	900: 'Black'
};
const weightName = (weight: number) => WEIGHT[Math.round(weight / 100) * 100] ?? 'Regular';

const shadowValue = (layer: ShadowLayer) => ({
	x: n(layer.x),
	y: n(layer.y),
	blur: n(layer.blur),
	spread: n(layer.spread),
	color: layer.color.hex8,
	type: layer.inset ? 'innerShadow' : 'dropShadow'
});

const NO_SHADOW = { x: '0', y: '0', blur: '0', spread: '0', color: '#00000000', type: 'dropShadow' };

function modeSet(tokens: BrandTokens, mode: Mode): Json {
	return {
		color: Object.fromEntries(
			tokens.colors.map((c) => [c.token, { value: c[mode].hex8, type: 'color', description: `${c.description} ${c[mode].css} in CSS.` }])
		),
		shadow: Object.fromEntries(
			tokens.shadows.map((s) => [
				s.size,
				{
					value: s[mode].length ? (s[mode].length === 1 ? shadowValue(s[mode][0]) : s[mode].map(shadowValue)) : NO_SHADOW,
					type: 'boxShadow',
					description: s.description
				}
			])
		)
	};
}

export function studioTokens(tokens: BrandTokens): Json {
	const global: Json = {
		fontFamilies: Object.fromEntries(
			tokens.fonts.map((font) => [font.role, { value: font.face.family, type: 'fontFamilies', description: `Loads from ${font.loads}.` }])
		),
		fontWeights: Object.fromEntries([
			...tokens.fonts.map((font) => [font.role, { value: weightName(font.weight), type: 'fontWeights' }]),
			['button', { value: weightName(tokens.text.find((s) => s.id === 'button')!.weight), type: 'fontWeights' }]
		]),
		fontSizes: Object.fromEntries(tokens.text.map((s) => [s.id, { value: n(s.size), type: 'fontSizes' }])),
		lineHeights: Object.fromEntries(tokens.text.map((s) => [s.id, { value: `${Math.round(s.lineHeight * 100)}%`, type: 'lineHeights' }])),
		letterSpacing: Object.fromEntries(
			tokens.text.map((s) => [s.id, { value: `${Math.round(s.letterSpacingEm * 1000) / 10}%`, type: 'letterSpacing' }])
		),
		typography: Object.fromEntries(
			tokens.text.map((s) => [
				s.id,
				{
					value: {
						fontFamily: `{fontFamilies.${s.role}}`,
						fontWeight: s.id === 'button' ? '{fontWeights.button}' : `{fontWeights.${s.role}}`,
						fontSize: `{fontSizes.${s.id}}`,
						lineHeight: `{lineHeights.${s.id}}`,
						letterSpacing: `{letterSpacing.${s.id}}`
					},
					type: 'typography',
					description: s.name
				}
			])
		),
		borderRadius: {
			...Object.fromEntries(
				tokens.radius.steps.map((step) => [
					step.name,
					{ value: n(step.px), type: 'borderRadius', description: step.factor === 1 ? tokens.radius.description : `${step.factor} times the base radius.` }
				])
			),
			...(tokens.radius.button ? { button: { value: n(tokens.radius.button.px), type: 'borderRadius', description: 'The radius of buttons, set apart from the other corners.' } } : {})
		},
		borderWidth: { default: { value: n(tokens.border.px), type: 'borderWidth', description: tokens.border.description } },
		motion: {
			duration: { value: tokens.motion.duration, type: 'other', description: `How long a transition takes. ${tokens.motion.description}` },
			easing: { value: tokens.motion.easing, type: 'other', description: 'The curve of every transition, as CSS.' },
			...(tokens.motion.entrance
				? {
						durationEntrance: { value: tokens.motion.entrance.duration, type: 'other', description: 'How long something takes to appear as a page opens or scrolls into view.' },
						easingEntrance: { value: tokens.motion.entrance.easing, type: 'other', description: 'The curve of what appears, as CSS.' }
					}
				: {})
		}
	};
	return {
		global,
		...Object.fromEntries(MODES.map((mode) => [mode, modeSet(tokens, mode)])),
		$themes: MODES.map((mode) => ({
			id: `${tokens.slug}-${mode}`,
			name: mode === 'light' ? 'Light' : 'Dark',
			group: 'Mode',
			selectedTokenSets: { global: 'enabled', [mode]: 'enabled' }
		})),
		$metadata: { tokenSetOrder: ['global', ...MODES] }
	};
}
