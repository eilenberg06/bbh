// How many captures run at once. Each one is a whole Chromium for up to a few minutes, so the
// process runs at most two, and a brand one at a time; the others wait their turn in order. A
// brand that already has a capture running and several waiting is told to wait instead of queueing more.

export const MAX_RUNNING = 2;
/** Per brand: one running and this many waiting. */
export const MAX_WAITING_PER_BRAND = 3;

type Waiter = { brand: string; start: () => void };

type Queue = { running: Map<string, number>; waiting: Waiter[]; total: number };
const g = globalThis as unknown as { __boQueue?: Queue };
const q: Queue = (g.__boQueue ||= { running: new Map(), waiting: [], total: 0 });

const runningOf = (brand: string) => q.running.get(brand) ?? 0;

/** Whether a brand may queue another capture now; the sentence says why not. */
export function roomFor(brand: string): { ok: true } | { ok: false; reason: string } {
	const waiting = q.waiting.filter((w) => w.brand === brand).length;
	if (runningOf(brand) >= 1 && waiting >= MAX_WAITING_PER_BRAND)
		return { ok: false, reason: `This brand already has a capture running and ${waiting} waiting. Wait for them to finish, then start another.` };
	return { ok: true };
}

function pump() {
	for (let i = 0; i < q.waiting.length && q.total < MAX_RUNNING; ) {
		const w = q.waiting[i];
		if (runningOf(w.brand) >= 1) {
			i++;
			continue;
		}
		q.waiting.splice(i, 1);
		q.running.set(w.brand, runningOf(w.brand) + 1);
		q.total++;
		w.start();
	}
}

/**
 * Waits for a turn and returns the function that gives it back (call it once, when the capture
 * has ended). `onWait` is called once if the capture has to wait, with how many are ahead.
 */
export function takeTurn(brand: string, onWait?: (ahead: number) => void): Promise<() => void> {
	return new Promise((resolve) => {
		let released = false;
		const release = () => {
			if (released) return;
			released = true;
			q.total--;
			const n = runningOf(brand) - 1;
			if (n > 0) q.running.set(brand, n);
			else q.running.delete(brand);
			pump();
		};
		const me: Waiter = { brand, start: () => resolve(release) };
		q.waiting.push(me);
		pump();
		const ahead = q.waiting.indexOf(me);
		if (ahead >= 0) onWait?.(ahead);
	});
}

/** For tests: how many run and wait now. */
export const queueState = () => ({ running: q.total, waiting: q.waiting.length });
