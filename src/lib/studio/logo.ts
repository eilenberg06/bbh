import type { BoardLogo } from '../studio.ts';

/**
 * What the studio's state carries for a logo beyond `BoardLogo` in `src/lib/studio.ts` (where it
 * belongs once that file is opened): how the drawing goes on the brand colour, measured on the
 * server by `onGrounds` in `server/logo.ts`, so the Logo panel shows the version that is used there.
 */
export type LogoGrounds = {
	/** `one colour`: on the brand colour the mark stands in one colour, as the logo pack's avatar does. */
	onPrimary?: 'as is' | 'one colour';
	/** Whether that one colour (the brand's `primary-foreground`) is light or dark. */
	onPrimaryInk?: 'light' | 'dark';
};

export type ShownLogo = BoardLogo & LogoGrounds;
