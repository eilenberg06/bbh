/**
 * Whether a logo already says the brand's name, so a frame does not set the name again beside it
 * (the kit's sidebar and phone bar, the studio's top bar). Only the picture is known there, as an
 * address shown through `<img>`, so it is judged by its shape once it has loaded: a logo much wider
 * than tall is a wordmark or a lockup. The same line as the Applications page's `logosOf` and the
 * blocks' `BrandSign`.
 */

/** From this width-to-height ratio on, a logo is taken to carry the name. */
export const WORDMARK_RATIO = 2.4;

export const isWordmark = (width: number, height: number) => height > 0 && width / height >= WORDMARK_RATIO;

/** For an `<img onload>`: whether the picture that just loaded is a wordmark. */
export function loadedWordmark(event: Event): boolean {
	const img = event.currentTarget as HTMLImageElement;
	return isWordmark(img.naturalWidth, img.naturalHeight);
}
