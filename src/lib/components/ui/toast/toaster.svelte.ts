/**
 * The toasts of a page: short notes that something happened ("Saved", "Link copied"), shown in a
 * corner for a few seconds without taking the focus. Hand-made instead of `svelte-sonner`, with
 * the same calls: `toast('Saved')`, `toast.success(...)`, `toast.error(...)`, `toast.dismiss(id)`.
 * One `<Toaster />` on the page shows them; with several mounted, the first one does.
 */

export type ToastVariant = 'default' | 'success' | 'destructive';

export type ToastAction = { label: string; onClick: () => void };

export type ToastOptions = {
	description?: string;
	variant?: ToastVariant;
	/** How long it stays, in milliseconds; `Infinity` keeps it until it is closed. */
	duration?: number;
	/** One button, such as "Undo". Clicking it also closes the toast. */
	action?: ToastAction;
};

export type ToastItem = Required<Pick<ToastOptions, 'variant' | 'duration'>> &
	Omit<ToastOptions, 'variant' | 'duration'> & {
		id: number;
		title: string;
		/** Set when it is leaving: it plays its closing motion, then is removed. */
		closing: boolean;
	};

/** Long enough to read a short sentence twice; an error stays longer. */
export const DEFAULT_DURATION = 5000;
const ERROR_DURATION = 8000;

/** More than this at once is noise: the oldest make way. */
export const MAX_TOASTS = 3;

export class Toaster {
	toasts = $state<ToastItem[]>([]);
	/** The `<Toaster />` elements on the page, in the order they were mounted; the first one shows. */
	#mounted = $state<symbol[]>([]);
	#next = 1;

	show(title: string, options: ToastOptions = {}): number {
		const variant = options.variant ?? 'default';
		const item: ToastItem = {
			...options,
			id: this.#next++,
			title,
			variant,
			duration: options.duration ?? (variant === 'destructive' ? ERROR_DURATION : DEFAULT_DURATION),
			closing: false
		};
		const open = this.toasts.filter((toast) => !toast.closing);
		for (const old of open.slice(0, Math.max(0, open.length - MAX_TOASTS + 1))) this.dismiss(old.id);
		this.toasts.push(item);
		return item.id;
	}

	/** Starts the closing of one toast, or of all of them without an id. */
	dismiss(id?: number) {
		for (const toast of this.toasts) if (id === undefined || toast.id === id) toast.closing = true;
	}

	/** Takes a toast off the list once its closing motion has played. */
	remove(id: number) {
		this.toasts = this.toasts.filter((toast) => toast.id !== id);
	}

	/** Called by each `<Toaster />` as it mounts; `shows` then says whether it is the one that shows. */
	claim(token: symbol) {
		this.#mounted.push(token);
	}

	release(token: symbol) {
		this.#mounted = this.#mounted.filter((other) => other !== token);
		// Nobody left to show them: they would pop up, stale, on the next page that has a toaster.
		if (!this.#mounted.length) this.toasts = [];
	}

	shows(token: symbol) {
		return this.#mounted[0] === token;
	}
}

/** The page's toaster. */
export const toaster = new Toaster();

type Shortcut = (title: string, options?: Omit<ToastOptions, 'variant'>) => number;

export const toast: ((title: string, options?: ToastOptions) => number) & {
	success: Shortcut;
	error: Shortcut;
	dismiss: (id?: number) => void;
} = Object.assign((title: string, options?: ToastOptions) => toaster.show(title, options), {
	success: ((title, options) => toaster.show(title, { ...options, variant: 'success' })) as Shortcut,
	error: ((title, options) => toaster.show(title, { ...options, variant: 'destructive' })) as Shortcut,
	dismiss: (id?: number) => toaster.dismiss(id)
});
