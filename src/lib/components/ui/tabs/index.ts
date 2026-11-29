// The tabs, in the parts and names of shadcn-svelte, on bits-ui, with a moving indicator and a `line` variant.
import Root from './tabs.svelte';
import List, { tabsIndicatorVariants, tabsListVariants, type TabsListVariant } from './tabs-list.svelte';
import Trigger, { tabsTriggerVariants } from './tabs-trigger.svelte';
import Content from './tabs-content.svelte';

export {
	Root,
	List,
	Trigger,
	Content,
	tabsIndicatorVariants,
	tabsListVariants,
	tabsTriggerVariants,
	type TabsListVariant,
	//
	Root as Tabs,
	List as TabsList,
	Trigger as TabsTrigger,
	Content as TabsContent
};
