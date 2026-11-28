/**
 * Absolute addresses of the brand a request is about, for texts that leave the server: tool
 * replies, exports, files for agents. `brandUrl(origin, '/kit')` is `<origin>/kit` today; when
 * brands live under `/b/<brand>/...` this is the one place on the server that adds the prefix.
 * Every address the server writes out goes through here.
 */
export function brandUrl(origin: string, path: string): string {
	return `${origin}${brandPrefix()}${path}`;
}

/** The prefix of the brand the current request is about: empty while there is one brand per server. */
export function brandPrefix(): string {
	return '';
}
