/**
 * Puts a text on the clipboard for the kit's copy buttons, and says whether it worked. The
 * clipboard API only exists on a secure address (HTTPS or localhost); a kit opened over plain HTTP
 * on a network, or a browser that refuses the permission, still copies through a hidden text
 * field and the older copy command, so a button never silently does nothing.
 */
export async function copyText(text: string): Promise<boolean> {
	try {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(text);
			return true;
		}
	} catch {
		// Refused: try the older way below.
	}
	const field = document.createElement('textarea');
	field.value = text;
	field.setAttribute('readonly', '');
	field.style.position = 'fixed';
	field.style.opacity = '0';
	field.style.pointerEvents = 'none';
	const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
	document.body.append(field);
	field.select();
	let done = false;
	try {
		done = document.execCommand('copy');
	} catch {
		done = false;
	}
	field.remove();
	focused?.focus();
	return done;
}
