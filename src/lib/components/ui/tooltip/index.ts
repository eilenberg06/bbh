// The tooltip, in the parts and names of shadcn-svelte, on bits-ui.
import Root from './tooltip.svelte';
import Provider from './tooltip-provider.svelte';
import Trigger from './tooltip-trigger.svelte';
import Portal from './tooltip-portal.svelte';
import Content, { tooltipPanel } from './tooltip-content.svelte';

export {
	Root,
	Provider,
	Trigger,
	Portal,
	Content,
	tooltipPanel,
	//
	Root as Tooltip,
	Provider as TooltipProvider,
	Trigger as TooltipTrigger,
	Portal as TooltipPortal,
	Content as TooltipContent
};
