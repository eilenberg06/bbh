import { textFile, type Exporter } from '../index.ts';
import { brandTokens } from '../tokens/model.ts';
import { brandKotlin, brandSwift, colorsXml } from '../tokens/native.ts';

/**
 * The brand for native apps: SwiftUI, Jetpack Compose and Android colour resources, with light
 * and dark mode, made from the same tokens as the web files.
 */

export const exporters: Exporter[] = [
	{
		file: 'Brand.swift',
		title: 'SwiftUI',
		what: 'Colours that follow light and dark mode, fonts and text styles, radii, shadows and the animation curve for SwiftUI (iOS 14, macOS 11 and later).',
		group: 'tokens',
		install: 'curl -fsSLO {url}',
		build: (context) => textFile(brandSwift(brandTokens(context)), 'text/x-swift')
	},
	{
		file: 'Brand.kt',
		title: 'Jetpack Compose',
		what: 'A Material 3 BrandTheme with the brand’s colours in light and dark, type, shapes, shadows and motion for Jetpack Compose.',
		group: 'tokens',
		install: 'curl -fsSLO {url}',
		build: (context) => textFile(brandKotlin(brandTokens(context)), 'text/x-kotlin')
	},
	{
		file: 'colors.xml',
		title: 'Android colours',
		what: 'The colour roles as Android resources for res/values/colors.xml (light mode).',
		group: 'tokens',
		install: 'curl -fsSLO {url}',
		build: (context) => textFile(colorsXml(brandTokens(context), 'light'), 'application/xml')
	},
	{
		file: 'colors-night.xml',
		title: 'Android colours, dark mode',
		what: 'The same colour names for dark mode, for res/values-night/colors.xml.',
		group: 'tokens',
		install: 'curl -fsSL {url} -o colors.xml',
		build: (context) => textFile(colorsXml(brandTokens(context), 'dark'), 'application/xml')
	}
];
