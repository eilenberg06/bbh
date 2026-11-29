/**
 * How many Chromium browsers this server runs at once. A browser takes a few hundred megabytes, and
 * anyone who may add a website or open a PDF could otherwise start as many as they like and take
 * the server down. Every place that launches a browser asks here first and waits its turn.
 *
 * Two kinds, each with its own limit, so that a long capture never holds up a short render:
 * `capture` for reading websites, profiles and films (minutes), `render` for the kit PDF, the
 * application pictures and `brand.html` (seconds). For the whole process, not per brand.
 */

export type BrowserUse = 'capture' | 'render';

const LIMITS: Record<BrowserUse, number> = { capture: 2, render: 2 };

type Turns = { running: number; waiting: (() => void)[] };

// On `globalThis`: in dev a module is loaded again when it is edited, and a second counter would
// let twice as many browsers run.
const shared = globalThis as { __bbhBrowsers?: Record<BrowserUse, Turns> };
const turns = (shared.__bbhBrowsers ??= {
	capture: { running: 0, waiting: [] },
	render: { running: 0, waiting: [] }
});

/** How many of this kind are running and how many wait, for a message such as "waiting for its turn". */
export const browserLoad = (use: BrowserUse) => ({ running: turns[use].running, waiting: turns[use].waiting.length });

/**
 * Waits for a turn and gives back the function that ends it. Call that function exactly once, in a
 * `finally`, when the browser is closed; calling it again does nothing.
 */
export async function acquireBrowser(use: BrowserUse): Promise<() => void> {
	const mine = turns[use];
	if (mine.running >= LIMITS[use]) await new Promise<void>((go) => mine.waiting.push(go));
	else mine.running++;
	let released = false;
	return () => {
		if (released) return;
		released = true;
		const next = mine.waiting.shift();
		// The turn is handed straight to the next in line, so the count stays as it is.
		if (next) next();
		else mine.running--;
	};
}

/** Runs `work` while holding a turn, and gives the turn back however it ends. */
export async function withBrowser<T>(use: BrowserUse, work: () => Promise<T>): Promise<T> {
	const release = await acquireBrowser(use);
	try {
		return await work();
	} finally {
		release();
	}
}
