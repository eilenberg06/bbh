// The accordion, in the parts and names of shadcn-svelte, on bits-ui.
import Root from './accordion.svelte';
import Item from './accordion-item.svelte';
import Trigger, { accordionChevronClass, accordionTriggerClass } from './accordion-trigger.svelte';
import Content from './accordion-content.svelte';

export {
	Root,
	Item,
	Trigger,
	Content,
	accordionChevronClass,
	accordionTriggerClass,
	//
	Root as Accordion,
	Item as AccordionItem,
	Trigger as AccordionTrigger,
	Content as AccordionContent
};
