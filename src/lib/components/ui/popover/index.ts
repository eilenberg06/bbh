// The popover, in the parts and names of shadcn-svelte, on bits-ui.
import Root from './popover.svelte';
import Trigger from './popover-trigger.svelte';
import Close from './popover-close.svelte';
import Portal from './popover-portal.svelte';
import Content, { floatIn, popoverPanel } from './popover-content.svelte';

export {
	Root,
	Trigger,
	Close,
	Portal,
	Content,
	floatIn,
	popoverPanel,
	//
	Root as Popover,
	Trigger as PopoverTrigger,
	Close as PopoverClose,
	Portal as PopoverPortal,
	Content as PopoverContent
};
