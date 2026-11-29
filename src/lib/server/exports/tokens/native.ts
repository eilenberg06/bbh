import { wcagContrast } from 'culori';
import { headline, plain, type BrandTokens, type ColorToken, type Font, type Mode } from './model.ts';
import type { Rgba, ShadowLayer } from './values.ts';

/**
 * The brand for apps: `Brand.swift` (SwiftUI), `Brand.kt` (Jetpack Compose with Material 3) and
 * `colors.xml` / `colors-night.xml` (Android resources). Native code has no CSS, so every value
 * is worked out here: colours in sRGB (OKLCH mapped into it, as the hex values elsewhere),
 * shadows with their theme colour and `color-mix` resolved per mode, lengths in points / dp.
 *
 * None of this has run through a Swift or Kotlin compiler in this project's tests; the files use
 * only long-standing API (SwiftUI from iOS 14 and macOS 11, Compose Material 3) and are checked
 * by their tests for the shape of every declaration.
 */

const n = (value: number, digits = 3) => {
	const k = 10 ** digits;
	const r = Math.round(value * k) / k;
	return Number.isInteger(r) ? `${r}.0` : String(r);
};

/** `card-foreground` as `cardForeground`, `chart-1` as `chart1`, `2xl` as `xxl`. */
export const camel = (name: string) =>
	name === '2xl'
		? 'xxl'
		: name.replace(/-([a-z0-9])/g, (_, char: string) => char.toUpperCase()).replace(/^[0-9]/, (digit) => `_${digit}`);

const pascal = (name: string) => {
	const c = camel(name);
	return c[0].toUpperCase() + c.slice(1);
};

const lineComment = (prefix: string, lines: string[]) => lines.map((line) => (line ? `${prefix} ${line}` : prefix)).join('\n');

/** Shadow layers of both modes side by side; a layer missing in one mode is taken from the other. */
const paired = (light: ShadowLayer[], dark: ShadowLayer[]) =>
	Array.from({ length: Math.max(light.length, dark.length) }, (_, i) => ({ light: light[i] ?? dark[i], dark: dark[i] ?? light[i] }));

const fontNote = (font: Font) =>
	plain(
		font.face.source === 'system'
			? `${font.face.family} (a system face).`
			: `${font.face.family}: add the font files to the app (${font.face.source === 'files' ? 'the brand’s own files' : 'Google Fonts'}); until then the system ${font.generic} face is used.`
	);

// ---------- Swift ----------

const swiftRgba = (c: Rgba) => `(${c.srgb.map((v) => n(v, 4)).join(', ')}, ${n(c.alpha, 3)})`;

const SWIFT_WEIGHT: Record<number, string> = {
	100: 'ultraLight',
	200: 'thin',
	300: 'light',
	400: 'regular',
	500: 'medium',
	600: 'semibold',
	700: 'bold',
	800: 'heavy',
	900: 'black'
};
const swiftWeight = (weight: number) => SWIFT_WEIGHT[Math.min(900, Math.max(100, Math.round(weight / 100) * 100))];

const SWIFT_DESIGN = { serif: '.serif', 'sans-serif': '.default', monospace: '.monospaced' } as const;

/** The text style a size scales with under Dynamic Type. */
const SWIFT_RELATIVE: Record<string, string> = {
	'heading-1': '.largeTitle',
	'heading-2': '.title',
	'heading-3': '.title2',
	'heading-4': '.title3',
	body: '.body',
	small: '.subheadline',
	button: '.subheadline',
	code: '.callout'
};

export function brandSwift(tokens: BrandTokens): string {
	const colors = tokens.colors
		.map((c) => `\t\t/// ${c.description}\n\t\tpublic static var ${camel(c.token)}: Color { Brand.adaptive(light: ${swiftRgba(c.light)}, dark: ${swiftRgba(c.dark)}) }`)
		.join('\n');
	const families = tokens.fonts
		.map((font) => `\t\t/// ${fontNote(font)}\n\t\tpublic static let ${font.role}Family = ${JSON.stringify(font.face.family)}`)
		.join('\n');
	const faceFn = (font: Font) =>
		font.face.source === 'system'
			? `.system(size: size, weight: weight, design: ${SWIFT_DESIGN[font.generic]})`
			: `.custom(${font.role}Family, size: size, relativeTo: style).weight(weight)`;
	const faceFns = tokens.fonts
		.map(
			(font) =>
				`\t\t/// The ${font.role} face at a size, in the weight it is set in unless given.\n\t\tpublic static func ${font.role}(size: CGFloat, weight: Font.Weight = .${swiftWeight(font.weight)}, relativeTo style: Font.TextStyle = ${font.role === 'heading' ? '.title' : font.role === 'mono' ? '.callout' : '.body'}) -> Font {\n\t\t\t${faceFn(font)}\n\t\t}`
		)
		.join('\n\n');
	const styles = tokens.text
		.map(
			(s) =>
				`\t\t/// ${s.name}: ${s.size} pt, line height ${n(s.lineHeight, 2)} times the size, tracking ${n(s.letterSpacing, 2)} pt.\n\t\tpublic static var ${camel(s.id)}: Font { Fonts.${s.role}(size: ${s.size}, weight: .${swiftWeight(s.weight)}, relativeTo: ${SWIFT_RELATIVE[s.id] ?? '.body'}) }`
		)
		.join('\n');
	const tracking = tokens.text.map((s) => `\t\tpublic static let ${camel(s.id)}: CGFloat = ${n(s.letterSpacing, 3)}`).join('\n');
	const radii = tokens.radius.steps.map((step) => `\t\tpublic static let ${camel(step.name)}: CGFloat = ${n(step.px, 2)}`).join('\n');
	const shadow = (layer: { light: ShadowLayer; dark: ShadowLayer }) =>
		`Shadow(color: Brand.adaptive(light: ${swiftRgba(layer.light.color)}, dark: ${swiftRgba(layer.dark.color)}), radius: ${n(layer.light.blur / 2, 2)}, x: ${n(layer.light.x, 2)}, y: ${n(layer.light.y, 2)})`;
	const shadows = tokens.shadows
		.map((s) => {
			const layers = paired(s.light, s.dark).filter((l) => !l.light.inset);
			return `\t\t/// ${s.description}\n\t\tpublic static var ${s.size}: [Shadow] { [${layers.map(shadow).join(', ')}] }`;
		})
		.join('\n');
	const [x1, y1, x2, y2] = tokens.motion.curve;
	const header = [
		...headline(tokens, 'colours, fonts, radii, shadows and motion for SwiftUI.'),
		'',
		'Add this file to the app target. Colours follow light and dark mode by themselves:',
		'  Text("Hello").font(Brand.Typography.heading1).foregroundStyle(Brand.Colors.foreground)',
		'  RoundedRectangle(cornerRadius: Brand.Radius.lg).fill(Brand.Colors.card).brandShadow(Brand.Shadows.sm)',
		'  withAnimation(Brand.Motion.animation) { ... }',
		'Colours are sRGB (the brand’s OKLCH mapped into it). SwiftUI shadows have no spread, and',
		'their radius is half the CSS blur. A font that is not in the app falls back to the system face.'
	];
	return `${lineComment('//', header)}

import SwiftUI
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// The design tokens of ${tokens.name}.
public enum Brand {
	/// The colour roles of the theme. ${tokens.about.colors}
	public enum Colors {
${colors}
	}

	/// The faces. ${tokens.about.fonts}
	public enum Fonts {
${families}

${faceFns}
	}

	/// The text styles, as shadcn/ui sets them, in the brand's faces.
	public enum Typography {
${styles}
	}

	/// Letter spacing of each text style, in points, for \`.tracking(_:)\`.
	public enum Tracking {
${tracking}
	}

	/// Corner radii in points. \`lg\` is the base radius. ${tokens.about.roundness}
	public enum Radius {
${radii}
	}

	/// The width of every border, in points.
	public static let borderWidth: CGFloat = ${n(tokens.border.px, 2)}

	/// One layer of a shadow, as SwiftUI's \`.shadow(color:radius:x:y:)\` takes it.
	public struct Shadow {
		public let color: Color
		public let radius: CGFloat
		public let x: CGFloat
		public let y: CGFloat
	}

	/// Elevation. ${tokens.about.surface}
	public enum Shadows {
${shadows}
	}

	/// Transitions. ${tokens.motion.description}
	public enum Motion {
		/// How long a transition takes, in seconds.
		public static let duration: Double = ${n(tokens.motion.ms / 1000, 4)}
		/// The curve as its control points: ${tokens.motion.easing}${tokens.motion.exact ? '' : ' is no curve; this is the nearest one'}.
		public static let curve: (Double, Double, Double, Double) = (${[x1, y1, x2, y2].map((v) => n(v)).join(', ')})
		public static var animation: Animation { .timingCurve(curve.0, curve.1, curve.2, curve.3, duration: duration) }${
			tokens.motion.entrance
				? `
		/// How long something takes to appear as a screen opens, in seconds.
		public static let entranceDuration: Double = ${n(tokens.motion.entrance.ms / 1000, 4)}
		/// The curve of what appears: ${tokens.motion.entrance.easing}${tokens.motion.entrance.exact ? '' : ' is no curve; this is the nearest one'}.
		public static let entranceCurve: (Double, Double, Double, Double) = (${tokens.motion.entrance.curve.map((v) => n(v)).join(', ')})
		public static var entrance: Animation { .timingCurve(entranceCurve.0, entranceCurve.1, entranceCurve.2, entranceCurve.3, duration: entranceDuration) }`
				: ''
		}
	}

	/// A colour for light and dark mode, from sRGB channels.
	static func adaptive(light: (CGFloat, CGFloat, CGFloat, CGFloat), dark: (CGFloat, CGFloat, CGFloat, CGFloat)) -> Color {
		#if os(watchOS)
		// watchOS is always dark.
		return Color(.sRGB, red: Double(dark.0), green: Double(dark.1), blue: Double(dark.2), opacity: Double(dark.3))
		#elseif canImport(UIKit)
		return Color(UIColor { traits in
			let c = traits.userInterfaceStyle == .dark ? dark : light
			return UIColor(red: c.0, green: c.1, blue: c.2, alpha: c.3)
		})
		#elseif canImport(AppKit)
		return Color(NSColor(name: nil) { appearance in
			let c = appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? dark : light
			return NSColor(srgbRed: c.0, green: c.1, blue: c.2, alpha: c.3)
		})
		#else
		return Color(.sRGB, red: Double(light.0), green: Double(light.1), blue: Double(light.2), opacity: Double(light.3))
		#endif
	}
}

/// Draws the layers of a brand shadow under a view.
private struct BrandShadowModifier: ViewModifier {
	let layers: [Brand.Shadow]

	func body(content: Content) -> some View {
		layers.reduce(AnyView(content)) { view, layer in
			AnyView(view.shadow(color: layer.color, radius: layer.radius, x: layer.x, y: layer.y))
		}
	}
}

public extension View {
	/// A brand shadow: \`.brandShadow(Brand.Shadows.md)\`.
	func brandShadow(_ layers: [Brand.Shadow]) -> some View {
		modifier(BrandShadowModifier(layers: layers))
	}
}
`;
}

// ---------- Kotlin ----------

const kotlinColor = (c: Rgba) => {
	const [r, g, b] = c.srgb.map((v) => Math.round(v * 255));
	const a = Math.round(c.alpha * 255);
	return `Color(0x${[a, r, g, b].map((v) => v.toString(16).padStart(2, '0').toUpperCase()).join('')})`;
};

const KOTLIN_KEYWORDS = new Set(['as', 'break', 'class', 'continue', 'do', 'else', 'false', 'for', 'fun', 'if', 'in', 'interface', 'is', 'null', 'object', 'package', 'return', 'super', 'this', 'throw', 'true', 'try', 'typealias', 'typeof', 'val', 'var', 'when', 'while']);

/** A Kotlin package for the brand: `halde.brand`. The app will usually move it into its own. */
export const kotlinPackage = (slug: string) => {
	const part = slug.replace(/[^a-z0-9]/g, '').replace(/^[0-9]+/, '') || 'app';
	return `${KOTLIN_KEYWORDS.has(part) ? `${part}_` : part}.brand`;
};

/** White or black, whichever reads better on a colour: Material wants an "on" colour for errors. */
const onColor = (c: Rgba) => (wcagContrast(c.hex, '#ffffff') >= wcagContrast(c.hex, '#000000') ? 'Color(0xFFFFFFFF)' : 'Color(0xFF000000)');

const dp = (v: number) => `${n(v, 2)}.dp`.replace('.0.dp', '.dp');
const sp = (v: number) => `${n(v, 2)}.sp`.replace('.0.sp', '.sp');

export function brandKotlin(tokens: BrandTokens): string {
	const byToken = (mode: Mode) => Object.fromEntries(tokens.colors.map((c) => [c.token, c[mode]])) as Record<ColorToken['token'], Rgba>;
	const fields = tokens.colors.map((c) => `\t/** ${c.description} */\n\tval ${camel(c.token)}: Color,`).join('\n');
	const values = (mode: Mode) => tokens.colors.map((c) => `\t${camel(c.token)} = ${kotlinColor(c[mode])},`).join('\n');
	const scheme = (mode: Mode) => {
		const c = byToken(mode);
		return [
			['primary', 'primary'],
			['onPrimary', 'primaryForeground'],
			['primaryContainer', 'secondary'],
			['onPrimaryContainer', 'secondaryForeground'],
			['secondary', 'secondary'],
			['onSecondary', 'secondaryForeground'],
			['secondaryContainer', 'secondary'],
			['onSecondaryContainer', 'secondaryForeground'],
			['tertiary', 'accentForeground'],
			['onTertiary', 'accent'],
			['tertiaryContainer', 'accent'],
			['onTertiaryContainer', 'accentForeground'],
			['background', 'background'],
			['onBackground', 'foreground'],
			['surface', 'card'],
			['onSurface', 'cardForeground'],
			['surfaceVariant', 'muted'],
			['onSurfaceVariant', 'mutedForeground'],
			['surfaceTint', 'primary'],
			['inverseSurface', 'foreground'],
			['inverseOnSurface', 'background'],
			['error', 'destructive'],
			['outline', 'border'],
			['outlineVariant', 'input']
		]
			.map(([role, field]) => `\t\t${role} = ${field},`)
			.join('\n')
			.concat(`\n\t\tonError = ${onColor(c.destructive)},`)
			.concat(`\n\t\terrorContainer = destructive.copy(alpha = 0.12f),\n\t\tonErrorContainer = destructive,`);
	};
	const shadowLayer = (layer: ShadowLayer) =>
		`BrandShadowLayer(${kotlinColor(layer.color)}, offsetX = ${dp(layer.x)}, offsetY = ${dp(layer.y)}, blur = ${dp(layer.blur)}, spread = ${dp(layer.spread)}${layer.inset ? ', inset = true' : ''})`;
	const shadowSet = (mode: Mode) =>
		tokens.shadows.map((s) => `\t${s.size} = listOf(${s[mode].map(shadowLayer).join(', ')}),`).join('\n');
	const generic = { serif: 'FontFamily.Serif', 'sans-serif': 'FontFamily.SansSerif', monospace: 'FontFamily.Monospace' };
	const fontParams = tokens.fonts.map((font) => `\t/** ${fontNote(font)} */\n\tval ${font.role}: FontFamily = ${generic[font.generic]},`).join('\n');
	const textStyle = (id: string) => {
		const s = tokens.text.find((style) => style.id === id)!;
		return `TextStyle(fontFamily = fonts.${s.role}, fontWeight = FontWeight(${s.weight}), fontSize = ${sp(s.size)}, lineHeight = ${sp(s.size * s.lineHeight)}, letterSpacing = (${n(s.letterSpacingEm, 3)}).em)`;
	};
	const [x1, y1, x2, y2] = tokens.motion.curve;
	const pkg = kotlinPackage(tokens.slug);
	const header = [
		...headline(tokens, 'colours, type, shapes, shadows and motion for Jetpack Compose (Material 3).'),
		'',
		`Move it into your app's package (it is ${pkg} here) and wrap the app in BrandTheme { ... }.`,
		'MaterialTheme then carries the brand; every role of the theme is in Brand.colors.',
		'Fonts: pass your FontFamily objects to BrandTheme(fonts = BrandFonts(...)); until then the',
		'system faces are used. Colours are sRGB (the brand’s OKLCH mapped into it).',
		'Shadows are data: with Compose 1.9 draw a layer with Modifier.dropShadow(shape, Shadow(...)).'
	];
	return `${lineComment('//', header)}

package ${pkg}

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.tween
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

/** The colour roles of the theme. ${tokens.about.colors} */
@Immutable
data class BrandColors(
${fields}
)

val LightBrandColors = BrandColors(
${values('light')}
)

val DarkBrandColors = BrandColors(
${values('dark')}
)

/** The brand's colours as a Material 3 colour scheme. */
fun BrandColors.toColorScheme(dark: Boolean): ColorScheme =
	if (dark) darkColorScheme(
${scheme('dark')}
	) else lightColorScheme(
${scheme('light')}
	)

/** The faces. ${tokens.about.fonts} */
@Immutable
data class BrandFonts(
${fontParams}
)

/** The text styles, as shadcn/ui sets them, on Material's type roles. */
fun brandTypography(fonts: BrandFonts = BrandFonts()): Typography = Typography(
	displaySmall = ${textStyle('heading-1')},
	headlineLarge = ${textStyle('heading-1')},
	headlineMedium = ${textStyle('heading-2')},
	headlineSmall = ${textStyle('heading-3')},
	titleLarge = ${textStyle('heading-4')},
	titleMedium = ${textStyle('body').replace(/FontWeight\(\d+\)/, `FontWeight(${tokens.text.find((s) => s.id === 'button')!.weight})`)},
	bodyLarge = ${textStyle('body')},
	bodyMedium = ${textStyle('small')},
	labelLarge = ${textStyle('button')},
)

/** Corner radii and the border width. \`lg\` is the base radius. ${tokens.about.roundness} */
object BrandShape {
${tokens.radius.steps.map((step) => `\tval radius${pascal(step.name)}: Dp = ${dp(step.px)}`).join('\n')}
	val borderWidth: Dp = ${dp(tokens.border.px)}
}

/** shadcn/ui's corners on Material's shape roles: fields and buttons md, cards lg and xl. */
fun brandShapes(): Shapes = Shapes(
	extraSmall = RoundedCornerShape(BrandShape.radiusSm),
	small = RoundedCornerShape(BrandShape.radiusMd),
	medium = RoundedCornerShape(BrandShape.radiusLg),
	large = RoundedCornerShape(BrandShape.radiusXl),
	extraLarge = RoundedCornerShape(BrandShape.radiusXxl),
)

/** One layer of a shadow, as CSS draws it. */
@Immutable
data class BrandShadowLayer(
	val color: Color,
	val offsetX: Dp,
	val offsetY: Dp,
	val blur: Dp,
	val spread: Dp,
	val inset: Boolean = false,
)

/** Elevation, per mode. An empty list draws no shadow. ${tokens.about.surface} */
@Immutable
data class BrandShadows(
	val sm: List<BrandShadowLayer>,
	val md: List<BrandShadowLayer>,
	val lg: List<BrandShadowLayer>,
)

val LightBrandShadows = BrandShadows(
${shadowSet('light')}
)

val DarkBrandShadows = BrandShadows(
${shadowSet('dark')}
)

/** Transitions. ${tokens.motion.description} */
object BrandMotion {
	const val DurationMillis: Int = ${Math.round(tokens.motion.ms)}
	/** ${tokens.motion.easing}${tokens.motion.exact ? '' : ' is no curve; this is the nearest one'}. */
	val Easing = CubicBezierEasing(${[x1, y1, x2, y2].map((v) => `${n(v)}f`).join(', ')})
	fun <T> spec(): FiniteAnimationSpec<T> = tween(durationMillis = DurationMillis, easing = Easing)${
		tokens.motion.entrance
			? `
	/** How something appears as a screen opens: ${tokens.motion.entrance.easing}${tokens.motion.entrance.exact ? '' : ' is no curve; this is the nearest one'}. */
	const val EntranceDurationMillis: Int = ${Math.round(tokens.motion.entrance.ms)}
	val EntranceEasing = CubicBezierEasing(${tokens.motion.entrance.curve.map((v) => `${n(v)}f`).join(', ')})
	fun <T> entranceSpec(): FiniteAnimationSpec<T> = tween(durationMillis = EntranceDurationMillis, easing = EntranceEasing)`
			: ''
	}
}

val LocalBrandColors = staticCompositionLocalOf { LightBrandColors }
val LocalBrandShadows = staticCompositionLocalOf { LightBrandShadows }

/** The brand's tokens inside BrandTheme. */
object Brand {
	val colors: BrandColors
		@Composable @ReadOnlyComposable get() = LocalBrandColors.current
	val shadows: BrandShadows
		@Composable @ReadOnlyComposable get() = LocalBrandShadows.current
}

@Composable
fun BrandTheme(
	darkTheme: Boolean = isSystemInDarkTheme(),
	fonts: BrandFonts = BrandFonts(),
	content: @Composable () -> Unit,
) {
	val colors = if (darkTheme) DarkBrandColors else LightBrandColors
	CompositionLocalProvider(
		LocalBrandColors provides colors,
		LocalBrandShadows provides if (darkTheme) DarkBrandShadows else LightBrandShadows,
	) {
		MaterialTheme(
			colorScheme = colors.toColorScheme(darkTheme),
			typography = brandTypography(fonts),
			shapes = brandShapes(),
			content = content,
		)
	}
}
`;
}

// ---------- Android resources ----------

/** An Android colour: `#RRGGBB`, or `#AARRGGBB` with transparency. */
const androidColor = (c: Rgba) => {
	const [r, g, b] = c.srgb.map((v) => Math.round(v * 255));
	const hex = (values: number[]) => `#${values.map((v) => v.toString(16).padStart(2, '0').toUpperCase()).join('')}`;
	return c.alpha < 1 ? hex([Math.round(c.alpha * 255), r, g, b]) : hex([r, g, b]);
};

/** XML comments may not hold two dashes in a row. */
const xmlComment = (text: string) => `<!-- ${text.replace(/-{2,}/g, '-').replace(/-$/, '- ')} -->`;

export function colorsXml(tokens: BrandTokens, mode: Mode): string {
	const header = [
		...headline(tokens, `the colours as Android resources, ${mode} mode.`),
		mode === 'light'
			? 'Put this file at res/values/colors.xml and colors-night.xml at res/values-night/colors.xml.'
			: 'Put this file at res/values-night/colors.xml, next to colors.xml in res/values/.',
		'Use them as @color/brand_primary; the night file switches them in dark mode.'
	];
	const lines = tokens.colors.map((c) => `\t${xmlComment(c.description)}\n\t<color name="brand_${c.token.replace(/-/g, '_')}">${androidColor(c[mode])}</color>`);
	return `<?xml version="1.0" encoding="utf-8"?>\n${header.map(xmlComment).join('\n')}\n<resources>\n${lines.join('\n')}\n</resources>\n`;
}
