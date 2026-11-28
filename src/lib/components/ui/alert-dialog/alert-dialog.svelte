<script lang="ts" module>
	import { createContext } from 'svelte';

	/** Lets the action close its alert dialog (bits-ui leaves that to the caller). */
	export const [getClose, setClose] = createContext<() => void>();
</script>

<script lang="ts">
	import { AlertDialog as AlertDialogPrimitive } from 'bits-ui';

	/**
	 * An alert dialog: a question that must be answered before going on, such as "delete this?".
	 * Unlike a dialog it does not close on a click outside; only its buttons and Escape close it.
	 */
	let { open = $bindable(false), ...restProps }: AlertDialogPrimitive.RootProps = $props();

	setClose(() => (open = false));
</script>

<AlertDialogPrimitive.Root bind:open {...restProps} />
