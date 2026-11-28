// The toaster's bookkeeping: what is shown, how long, what makes way, and which toaster shows.
import { describe, expect, it } from 'vitest';
import { DEFAULT_DURATION, MAX_TOASTS, Toaster } from './toaster.svelte.ts';

describe('Toaster', () => {
	it('adds toasts with their kind and a duration by kind', () => {
		const toaster = new Toaster();
		const plain = toaster.show('Saved');
		const error = toaster.show('Failed', { variant: 'destructive' });
		const kept = toaster.show('Stays', { duration: Infinity });
		expect(toaster.toasts.map((toast) => [toast.id, toast.variant, toast.duration])).toEqual([
			[plain, 'default', DEFAULT_DURATION],
			[error, 'destructive', 8000],
			[kept, 'default', Infinity]
		]);
		expect(new Set([plain, error, kept]).size).toBe(3);
	});

	it('closes one toast or all, and removes them only when asked', () => {
		const toaster = new Toaster();
		const a = toaster.show('A');
		toaster.show('B');
		toaster.dismiss(a);
		expect(toaster.toasts.map((toast) => toast.closing)).toEqual([true, false]);
		toaster.remove(a);
		expect(toaster.toasts.map((toast) => toast.title)).toEqual(['B']);
		toaster.dismiss();
		expect(toaster.toasts.every((toast) => toast.closing)).toBe(true);
	});

	it(`keeps at most ${MAX_TOASTS} open: the oldest make way`, () => {
		const toaster = new Toaster();
		for (let i = 1; i <= MAX_TOASTS + 2; i++) toaster.show(`T${i}`);
		const open = toaster.toasts.filter((toast) => !toast.closing).map((toast) => toast.title);
		expect(open).toEqual(['T3', 'T4', 'T5']);
	});

	it('lets the first mounted toaster show, hands over, and forgets toasts when none is left', () => {
		const toaster = new Toaster();
		const first = Symbol('first');
		const second = Symbol('second');
		toaster.claim(first);
		toaster.claim(second);
		expect([toaster.shows(first), toaster.shows(second)]).toEqual([true, false]);
		toaster.show('Hello');
		toaster.release(first);
		expect(toaster.shows(second)).toBe(true);
		expect(toaster.toasts).toHaveLength(1);
		toaster.release(second);
		expect(toaster.toasts).toHaveLength(0);
	});
});
