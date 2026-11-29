// Toasts, hand-made: the corner they appear in, one toast as it looks, and the calls that show them.
import Toaster from './toaster.svelte';
import Toast from './toast.svelte';

export { Toaster, Toast };
export {
	DEFAULT_DURATION,
	MAX_TOASTS,
	Toaster as ToasterState,
	toast,
	toaster,
	type ToastAction,
	type ToastItem,
	type ToastOptions,
	type ToastVariant
} from './toaster.svelte.ts';
