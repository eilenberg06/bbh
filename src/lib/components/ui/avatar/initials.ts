/**
 * The letters an avatar shows for a name: the first letters of the first and the last word
 * ("Mira Okafor" is "MO", "Lumen & Rye" is "LR"), one letter for one word, and "?" for nothing.
 * Words without a letter or digit ("&", "–") are skipped.
 */
export function initialsOf(name: string): string {
	const words = name
		.trim()
		.split(/\s+/)
		.map((word) => word.match(/[\p{L}\p{N}]/u)?.[0])
		.filter((letter): letter is string => !!letter);
	if (!words.length) return '?';
	const letters = words.length === 1 ? words[0] : words[0] + words.at(-1);
	return letters.toLocaleUpperCase();
}
