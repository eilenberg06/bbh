import { tick } from 'svelte';

/**
 * Previous on the second page leads to the first, where Previous is switched off; a switched-off
 * button lets go of the focus, and a keyboard user would start again at the top of the page. So
 * the focus moves to the page that is now open instead.
 */
export async function keepFocus(button: HTMLElement | null) {
	await tick();
	if (!(button instanceof HTMLButtonElement) || !button.disabled) return;
	const root = button.closest('[data-slot="pagination"]');
	root?.querySelector<HTMLElement>('[data-slot="pagination-link"][data-active]')?.focus();
}
