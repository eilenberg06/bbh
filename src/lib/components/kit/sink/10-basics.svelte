<script lang="ts" module>
	export const section = { id: 'basics', title: 'Basics', order: 10 };
</script>

<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Check from '@lucide/svelte/icons/check';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Heart from '@lucide/svelte/icons/heart';
	import LogOut from '@lucide/svelte/icons/log-out';
	import Mail from '@lucide/svelte/icons/mail';
	import Plus from '@lucide/svelte/icons/plus';
	import Settings from '@lucide/svelte/icons/settings';
	import Share2 from '@lucide/svelte/icons/share-2';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import type { Copy } from '#lib/components/brand/kit.ts';
	import { Badge, type BadgeVariant } from '#lib/components/ui/badge/index.ts';
	import { Button, buttonVariants, type ButtonVariant } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { Separator } from '#lib/components/ui/separator/index.ts';

	/**
	 * The kitchen sink's first section: the components that exist today (button, badge, card,
	 * input and label, separator, dropdown menu) in every variant, size and state, in the brand's
	 * words. Laid out with container queries, so it works as wide as the page and as half of it.
	 */
	let { name, copy }: { name: string; copy: Copy } = $props();

	// A button that carries the brand's name wraps when the name is one long word, as German ones can be.
	const NAMED = 'h-auto min-h-9 shrink py-2 whitespace-normal wrap-anywhere text-start';
	const uid = $props.id();

	/** A short handle for example addresses: "Lumen & Rye" becomes "lumenrye". */
	const handle = $derived(name.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'hello');
	const address = $derived(`hello@${handle}.com`);

	const VARIANTS: { variant: ButtonVariant; title: string; label: (copy: Copy) => string }[] = [
		{ variant: 'default', title: 'Default', label: (copy) => copy.button },
		{ variant: 'secondary', title: 'Secondary', label: () => 'Save for later' },
		{ variant: 'outline', title: 'Outline', label: () => 'Contact us' },
		{ variant: 'ghost', title: 'Ghost', label: () => 'Not now' },
		{ variant: 'destructive', title: 'Destructive', label: () => 'Delete' },
		{ variant: 'link', title: 'Link', label: () => 'Read more' }
	];

	/*
	 * A picture of a state cannot be hovered or focused, so these are the classes the button and
	 * the input take on in that state (the same as in their `hover:` and `focus-visible:` rules),
	 * put on directly. The live column beside them is the real thing to try.
	 */
	const HOVER: Record<NonNullable<ButtonVariant>, string> = {
		default: 'bg-primary/90',
		secondary: 'bg-secondary/80',
		outline: 'bg-accent text-accent-foreground dark:bg-input/50',
		ghost: 'bg-accent text-accent-foreground dark:bg-accent/50',
		destructive: 'bg-destructive/90',
		link: 'underline'
	};
	const FOCUS = 'border-ring ring-ring ring-[3px]';

	const BADGES: { variant: BadgeVariant; title: string }[] = [
		{ variant: 'default', title: 'New' },
		{ variant: 'secondary', title: 'In season' },
		{ variant: 'outline', title: 'Draft' },
		{ variant: 'destructive', title: 'Sold out' }
	];

	// The field that checks itself: invalid once something is typed that is not an address.
	let email = $state('');
	const emailInvalid = $derived(email.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));

	let picked = $state<string>();
	let liked = $state(false);
</script>

{#snippet label(text: string)}
	<p class="eyebrow text-muted-foreground">{text}</p>
{/snippet}

<!-- One column of at most the width there is (`grid-cols-1`), so the wide table scrolls inside itself instead of widening the page. -->
<div class="@container grid grid-cols-1 gap-10">
	<!-- Buttons -->
	<div class="grid grid-cols-1 gap-6">
		<div>
			<h3 class="heading text-lg">Buttons</h3>
			<p class="mt-1 text-sm text-muted-foreground">One default per view, for the action that matters most; the others step back from it.</p>
		</div>

		<div class="grid gap-3">
			{@render label('Variants')}
			<div class="flex flex-wrap items-center gap-2.5">
				{#each VARIANTS as { variant, label: text } (variant)}
					<Button {variant}>{text(copy)}</Button>
				{/each}
			</div>
		</div>

		<div class="grid gap-3">
			{@render label('Sizes')}
			<div class="flex flex-wrap items-center gap-2.5">
				<Button size="sm">{copy.button}</Button>
				<Button>{copy.button}</Button>
				<Button size="lg">{copy.button}</Button>
				<Separator orientation="vertical" class="mx-1 !min-h-6" />
				<Button size="icon-sm" variant="outline" aria-label="Add"><Plus aria-hidden="true" /></Button>
				<Button size="icon" variant="outline" aria-label="Share"><Share2 aria-hidden="true" /></Button>
				<Button size="icon-lg" variant="outline" aria-label="Settings"><Settings aria-hidden="true" /></Button>
			</div>
		</div>

		<div class="grid gap-3">
			{@render label('With icons, as a link, as a toggle')}
			<div class="flex flex-wrap items-center gap-2.5">
				<Button>{copy.button}<ArrowRight aria-hidden="true" /></Button>
				<Button variant="outline" class={NAMED}><Mail aria-hidden="true" />Write to {name}</Button>
				<Button variant="secondary" href="#{uid}-cards">See the cards</Button>
				<Button variant={liked ? 'default' : 'outline'} aria-pressed={liked} onclick={() => (liked = !liked)}>
					<Heart aria-hidden="true" class={liked ? 'fill-current' : ''} />{liked ? 'Saved' : 'Save'}
				</Button>
			</div>
		</div>

		<div class="grid grid-cols-1 gap-3">
			{@render label('States')}
			<div class="-mx-1 overflow-x-auto px-1 pb-1">
				<table class="w-full min-w-[34rem] border-separate border-spacing-y-2 text-start text-sm">
					<thead>
						<tr class="text-muted-foreground">
							<th scope="col" class="eyebrow pe-3 text-start font-medium"><span class="sr-only">Variant</span></th>
							<th scope="col" class="eyebrow pe-3 text-start font-medium">Try it</th>
							<th scope="col" class="eyebrow pe-3 text-start font-medium">Hover</th>
							<th scope="col" class="eyebrow pe-3 text-start font-medium">Focus</th>
							<th scope="col" class="eyebrow text-start font-medium">Disabled</th>
						</tr>
					</thead>
					<tbody>
						{#each VARIANTS as { variant, title, label: text } (variant)}
							<tr>
								<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">{title}</th>
								<td class="pe-3"><Button {variant} size="sm">{text(copy)}</Button></td>
								<!-- Pictures of a state: kept out of the tab order, so the keyboard only meets the live column. -->
								<td class="pe-3" inert><Button {variant} size="sm" class={HOVER[variant ?? 'default']}>{text(copy)}</Button></td>
								<td class="pe-3" inert><Button {variant} size="sm" class={FOCUS}>{text(copy)}</Button></td>
								<td inert><Button {variant} size="sm" disabled>{text(copy)}</Button></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Badges -->
	<div class="grid gap-6">
		<div>
			<h3 class="heading text-lg">Badges</h3>
			<p class="mt-1 text-sm text-muted-foreground">A word or two that labels something; never the only way to say it.</p>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			{#each BADGES as { variant, title } (variant)}
				<Badge {variant}>{title}</Badge>
			{/each}
			<Badge variant="secondary"><Sparkles aria-hidden="true" />{name}</Badge>
			<Badge variant="outline"><Check aria-hidden="true" />Approved</Badge>
			<Badge href="#{uid}-fields" variant="outline">A badge that links</Badge>
		</div>
	</div>

	<Separator />

	<!-- Cards -->
	<div class="grid gap-6">
		<div>
			<h3 id="{uid}-cards" class="heading scroll-mt-24 text-lg">Cards</h3>
			<p class="mt-1 text-sm text-muted-foreground">A surface that holds one thing: a title, what it is about, and what to do with it.</p>
		</div>
		<div class="grid gap-4 @2xl:grid-cols-[3fr_2fr]">
			<Card.Root>
				<Card.Header>
					<Card.Title class="heading text-lg/6">{copy.headline}</Card.Title>
					<Card.Description>{copy.body}</Card.Description>
					<Card.Action><Badge variant="secondary">New</Badge></Card.Action>
				</Card.Header>
				<Card.Content class="grid gap-2">
					<Label for="{uid}-card-email">Email</Label>
					<Input id="{uid}-card-email" type="email" autocomplete="email" placeholder={address} />
				</Card.Content>
				<Card.Footer class="flex-wrap gap-2">
					<Button>{copy.button}</Button>
					<Button variant="ghost">Not now</Button>
				</Card.Footer>
			</Card.Root>
			<div class="grid content-start gap-4">
				<Card.Root class="gap-2 py-5">
					<Card.Header class="px-5">
						<Card.Description>Made by</Card.Description>
						<Card.Title class="heading text-2xl">{name}</Card.Title>
					</Card.Header>
				</Card.Root>
				<Card.Root class="gap-3 py-5 shadow-none">
					<Card.Header class="px-5">
						<Card.Title>Without a shadow</Card.Title>
						<Card.Description>For cards that sit in a list or inside another card.</Card.Description>
					</Card.Header>
				</Card.Root>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Inputs and labels -->
	<div class="grid gap-6">
		<div>
			<h3 id="{uid}-fields" class="heading scroll-mt-24 text-lg">Inputs and labels</h3>
			<p class="mt-1 text-sm text-muted-foreground">Every field has a label above it; help and errors go below, in words that say what to do.</p>
		</div>

		<div class="grid gap-5 @xl:grid-cols-2">
			<div class="grid content-start gap-2">
				<Label for="{uid}-name">Name</Label>
				<Input id="{uid}-name" autocomplete="name" aria-describedby="{uid}-name-help" />
				<p id="{uid}-name-help" class="text-sm text-muted-foreground">As it should appear on the order.</p>
			</div>
			<div class="grid content-start gap-2">
				<Label for="{uid}-email">Email</Label>
				<Input
					id="{uid}-email"
					type="email"
					autocomplete="email"
					placeholder={address}
					bind:value={email}
					aria-invalid={emailInvalid || undefined}
					aria-describedby="{uid}-email-help"
				/>
				<p id="{uid}-email-help" class={['text-sm', emailInvalid ? 'text-destructive' : 'text-muted-foreground']} aria-live="polite">
					{emailInvalid ? 'An address needs a name, an @ and a domain.' : 'Type something that is not an address to see the error.'}
				</p>
			</div>
			<div class="grid content-start gap-2">
				<Label for="{uid}-search">Search</Label>
				<Input id="{uid}-search" type="search" placeholder="Search {name}" />
			</div>
			<div class="grid content-start gap-2">
				<Label for="{uid}-password">Password</Label>
				<Input id="{uid}-password" type="password" autocomplete="new-password" aria-describedby="{uid}-password-help" />
				<p id="{uid}-password-help" class="text-sm text-muted-foreground">At least twelve characters.</p>
			</div>
			<div class="grid content-start gap-2">
				<Label for="{uid}-file">A file</Label>
				<Input id="{uid}-file" type="file" />
			</div>
			<div class="grid content-start gap-2">
				<Label for="{uid}-inline">With a button</Label>
				<div class="flex gap-2">
					<Input id="{uid}-inline" type="email" autocomplete="email" placeholder={address} />
					<Button class="shrink-0">{copy.button}</Button>
				</div>
			</div>
		</div>

		<div class="grid gap-3">
			{@render label('States')}
			<div class="grid gap-4 @md:grid-cols-2 @3xl:grid-cols-4">
				<div class="grid content-start gap-2" inert>
					<Label for="{uid}-s-rest">Rest</Label>
					<Input id="{uid}-s-rest" value={name} />
				</div>
				<div class="grid content-start gap-2" inert>
					<Label for="{uid}-s-focus">Focus</Label>
					<Input id="{uid}-s-focus" value={name} class={FOCUS} />
				</div>
				<div class="grid content-start gap-2">
					<Label for="{uid}-s-disabled">Disabled</Label>
					<Input id="{uid}-s-disabled" value={name} disabled />
				</div>
				<div class="grid content-start gap-2" inert>
					<Label for="{uid}-s-invalid">Invalid</Label>
					<Input id="{uid}-s-invalid" value="{handle}@" aria-invalid="true" aria-describedby="{uid}-s-invalid-help" />
					<p id="{uid}-s-invalid-help" class="text-sm text-destructive">The domain is missing.</p>
				</div>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Separators -->
	<div class="grid gap-6">
		<div>
			<h3 class="heading text-lg">Separators</h3>
			<p class="mt-1 text-sm text-muted-foreground">A quiet line between groups, across or upright, in the brand's border width.</p>
		</div>
		<div class="max-w-md">
			<p class="heading">{name}</p>
			<p class="text-sm text-muted-foreground">{copy.headline}</p>
			<Separator class="my-4" />
			<div class="flex h-5 items-center gap-4 text-sm">
				<span>Story</span>
				<Separator orientation="vertical" />
				<span>Voice</span>
				<Separator orientation="vertical" />
				<span>Colours</span>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Dropdown menu -->
	<div class="grid gap-6">
		<div>
			<h3 class="heading text-lg">Dropdown menu</h3>
			<p class="mt-1 text-sm text-muted-foreground">Actions that do not need a button each. Opens with a click, Enter or the arrow keys.</p>
		</div>
		<div class="flex flex-wrap items-center gap-3">
			<DropdownMenu.Root>
				<DropdownMenu.Trigger class={buttonVariants({ variant: 'outline' })}>
					{name}<Ellipsis aria-hidden="true" />
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="start" class="w-56">
					<DropdownMenu.Label>{name}</DropdownMenu.Label>
					<DropdownMenu.Separator />
					<DropdownMenu.Group>
						<DropdownMenu.Item onSelect={() => (picked = copy.button)}>
							<Sparkles aria-hidden="true" />{copy.button}
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => (picked = 'Share')}>
							<Share2 aria-hidden="true" />Share
							<span class="ms-auto text-xs tracking-widest text-muted-foreground">⌘S</span>
						</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => (picked = 'Settings')}>
							<Settings aria-hidden="true" />Settings
						</DropdownMenu.Item>
						<DropdownMenu.Item disabled>
							<Mail aria-hidden="true" />Invite (not yet)
						</DropdownMenu.Item>
					</DropdownMenu.Group>
					<DropdownMenu.Separator />
					<DropdownMenu.Item variant="destructive" onSelect={() => (picked = 'Sign out')}>
						<LogOut aria-hidden="true" />Sign out
					</DropdownMenu.Item>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
			<p class="text-sm text-muted-foreground" aria-live="polite">
				{#if picked}You chose <span class="font-medium text-foreground">{picked}</span>.{:else}Nothing chosen yet.{/if}
			</p>
		</div>
		<!-- The open menu, drawn in place, so it can be seen without opening it (and in print). -->
		<div inert aria-hidden="true" class="grid gap-2">
			{@render label('Open')}
			<div class="w-56 rounded-md border-(length:--border-width) bg-popover p-1 text-popover-foreground shadow-md">
				<div class="px-2 py-1.5 text-sm font-semibold">{name}</div>
				<div class="-mx-1 my-1 h-(--border-width) bg-border"></div>
				<div class="flex items-center gap-2 rounded-sm bg-accent px-2 py-1.5 text-sm text-accent-foreground [&_svg]:size-4 [&_svg]:text-muted-foreground">
					<Sparkles />{copy.button}
				</div>
				<div class="flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm [&_svg]:size-4 [&_svg]:text-muted-foreground">
					<Share2 />Share<span class="ms-auto text-xs tracking-widest text-muted-foreground">⌘S</span>
				</div>
				<div class="flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm opacity-50 [&_svg]:size-4 [&_svg]:text-muted-foreground">
					<Mail />Invite (not yet)
				</div>
				<div class="-mx-1 my-1 h-(--border-width) bg-border"></div>
				<div class="flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-destructive [&_svg]:size-4">
					<LogOut />Sign out
				</div>
			</div>
		</div>
	</div>
</div>

<style>
	/* The pictures of a state are pictures: no pointer either, or "Hover" would change on hover. */
	[inert] {
		pointer-events: none;
	}
</style>
