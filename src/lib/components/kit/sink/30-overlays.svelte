<script lang="ts" module>
	export const section = { id: 'overlays', title: 'Overlays', order: 30 };
</script>

<script lang="ts">
	import Copy from '@lucide/svelte/icons/copy';
	import Info from '@lucide/svelte/icons/info';
	import Mail from '@lucide/svelte/icons/mail';
	import PanelLeft from '@lucide/svelte/icons/panel-left';
	import Plus from '@lucide/svelte/icons/plus';
	import Settings from '@lucide/svelte/icons/settings';
	import Share2 from '@lucide/svelte/icons/share-2';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import XIcon from '@lucide/svelte/icons/x';
	import { onMount } from 'svelte';
	import { at } from '#lib/at.ts';
	import type { Copy as Words } from '#lib/components/brand/kit.ts';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.ts';
	import { Button, buttonVariants } from '#lib/components/ui/button/index.ts';
	import * as Dialog from '#lib/components/ui/dialog/index.ts';
	import * as HoverCard from '#lib/components/ui/hover-card/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import * as Popover from '#lib/components/ui/popover/index.ts';
	import { Separator } from '#lib/components/ui/separator/index.ts';
	import * as Sheet from '#lib/components/ui/sheet/index.ts';
	import { Toast, Toaster, toast } from '#lib/components/ui/toast/index.ts';
	import * as Tooltip from '#lib/components/ui/tooltip/index.ts';
	import { cn } from '#lib/utils.ts';

	/**
	 * The kitchen sink's overlays: dialog, alert dialog, sheet, popover, tooltip, hover card and
	 * toast, each live and, beside it, drawn open in place, so a still picture and a printout show
	 * them too. The live ones open at the end of <body>, where the page puts the brand's look in
	 * the mode of the column last touched. Laid out with container queries, so it works as wide as
	 * the page and as half of it.
	 */
	let { name, copy }: { name: string; copy: Words } = $props();

	// A button that carries the brand's name wraps when the name is one long word, as German ones can be.
	const NAMED = 'h-auto min-h-9 shrink py-2 whitespace-normal wrap-anywhere text-start';
	const uid = $props.id();

	/** A short handle for example addresses: "Lumen & Rye" becomes "lumenrye". */
	const handle = $derived(name.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'hello');
	const address = $derived(`hello@${handle}.com`);
	const initial = $derived(name.trim().charAt(0).toUpperCase() || 'A');

	const isAddress = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

	// ---------- dialog ----------

	let dialogOpen = $state(false);
	let dialogEmail = $state('');
	let dialogTried = $state(false);
	const dialogInvalid = $derived(dialogTried && !isAddress(dialogEmail));

	function submitDialog(event: SubmitEvent) {
		event.preventDefault();
		dialogTried = true;
		if (!isAddress(dialogEmail)) return;
		dialogOpen = false;
		toast.success(`${name} will write to ${dialogEmail}`, { description: 'Nothing was sent: this is the kit.' });
		dialogEmail = '';
		dialogTried = false;
	}

	// ---------- alert dialog ----------

	function deleteDraft() {
		toast('The draft was deleted', {
			description: 'Not really: this is the kit.',
			action: { label: 'Undo', onClick: () => toast.success('The draft is back') }
		});
	}

	// ---------- sheet ----------

	const SIDES: { side: Sheet.Side; label: string }[] = [
		{ side: 'right', label: 'From the end' },
		{ side: 'left', label: 'From the start' },
		{ side: 'top', label: 'From the top' },
		{ side: 'bottom', label: 'From the bottom' }
	];
	let sheetSide = $state<Sheet.Side>('right');
	let sheetOpen = $state(false);

	// ---------- popover ----------

	let link = $state('');
	onMount(() => (link = location.href.split('#')[0]));

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(link);
			toast.success('Link copied');
		} catch {
			toast.error('The link could not be copied', { description: 'Select it and copy it by hand.' });
		}
	}

	// ---------- toasts ----------

	const TOASTS: { label: string; show: () => void }[] = [
		{ label: 'Plain', show: () => toast(copy.headline) },
		{ label: 'Success', show: () => toast.success('Saved', { description: `${name} is up to date.` }) },
		{ label: 'Error', show: () => toast.error('That did not work', { description: 'Check the connection and try again.' }) },
		{
			label: 'With an action',
			show: () => toast('Moved to the archive', { action: { label: 'Undo', onClick: () => toast('Back where it was') } })
		}
	];

	/*
	 * The pictures below are the open overlays drawn in place, with the components' own classes
	 * (exported from them), minus where they sit and how they move. They are pictures: out of the
	 * tab order and out of the accessibility tree.
	 */
	const PICTURE_PANEL = 'relative z-10 max-w-[min(32rem,100%)] sm:max-w-[min(32rem,100%)]';
</script>

{#snippet label(text: string)}
	<p class="eyebrow text-muted-foreground">{text}</p>
{/snippet}

{#snippet heading(title: string, about: string, keys: string)}
	<div>
		<h3 class="heading text-lg">{title}</h3>
		<p class="mt-1 text-sm text-muted-foreground">{about}</p>
		<p class="mt-1 text-sm text-muted-foreground">{keys}</p>
	</div>
{/snippet}

<!-- Something behind an overlay in a picture: a few lines of a page, so the veil has something to veil. -->
{#snippet page()}
	<div class="absolute inset-0 grid content-start gap-3 p-5" aria-hidden="true">
		<div class="h-3 w-1/3 rounded-sm bg-muted-foreground/25"></div>
		<div class="h-2 w-2/3 rounded-sm bg-muted-foreground/15"></div>
		<div class="h-2 w-1/2 rounded-sm bg-muted-foreground/15"></div>
		<div class="mt-3 h-16 w-full rounded-md bg-muted"></div>
		<div class="h-2 w-3/5 rounded-sm bg-muted-foreground/15"></div>
		<div class="h-2 w-2/5 rounded-sm bg-muted-foreground/15"></div>
	</div>
{/snippet}

{#snippet close()}
	<span class={Dialog.closeClass}><XIcon /></span>
{/snippet}

<Tooltip.Provider>
	<div class="@container grid grid-cols-1 gap-10">
		<!-- Dialog -->
		<div class="grid min-w-0 grid-cols-1 gap-6">
			{@render heading(
				'Dialog',
				'A window over the page for one task that needs the whole attention, such as a short form.',
				'Enter or Space opens it; Tab stays inside; Escape, a click outside or the x closes it, and the focus goes back to the button.'
			)}
			<div class="flex flex-wrap items-center gap-3">
				<Dialog.Root bind:open={dialogOpen}>
					<Dialog.Trigger class={buttonVariants({ variant: 'outline', class: NAMED })}><Mail aria-hidden="true" />Hear from {name}</Dialog.Trigger>
					<Dialog.Content>
						<form class="grid gap-4" novalidate onsubmit={submitDialog}>
							<Dialog.Header>
								<Dialog.Title>Hear from {name}</Dialog.Title>
								<Dialog.Description>{copy.body}</Dialog.Description>
							</Dialog.Header>
							<div class="grid gap-2">
								<Label for="{uid}-dialog-email">Email</Label>
								<Input
									id="{uid}-dialog-email"
									type="email"
									autocomplete="email"
									placeholder={address}
									bind:value={dialogEmail}
									aria-invalid={dialogInvalid || undefined}
									aria-describedby="{uid}-dialog-help"
								/>
								<p id="{uid}-dialog-help" class={['text-sm', dialogInvalid ? 'text-destructive' : 'text-muted-foreground']} aria-live="polite">
									{dialogInvalid ? 'An address needs a name, an @ and a domain.' : 'One letter a month, no more.'}
								</p>
							</div>
							<Dialog.Footer>
								<Dialog.Close class={buttonVariants({ variant: 'outline' })}>Not now</Dialog.Close>
								<Button type="submit">{copy.button}</Button>
							</Dialog.Footer>
						</form>
					</Dialog.Content>
				</Dialog.Root>
			</div>
			<div inert aria-hidden="true" class="grid min-w-0 gap-2">
				{@render label('Open')}
				<div class="relative grid place-items-center overflow-hidden rounded-lg border border-border bg-background px-4 py-10">
					{@render page()}
					<div class={cn(Dialog.overlayClass, 'absolute z-0')}></div>
					<div class={cn(Dialog.dialogPanel, PICTURE_PANEL)}>
						<div class="flex flex-col gap-2 pe-6 text-start">
							<p class="heading text-lg leading-tight">Hear from {name}</p>
							<p class="line-clamp-3 text-sm text-muted-foreground">{copy.body}</p>
						</div>
						<div class="grid gap-2">
							<Label>Email</Label>
							<Input placeholder={address} tabindex={-1} />
						</div>
						<div class="flex flex-wrap-reverse justify-end gap-2">
							<span class={buttonVariants({ variant: 'outline' })}>Not now</span>
							<span class={buttonVariants()}>{copy.button}</span>
						</div>
						{@render close()}
					</div>
				</div>
			</div>
		</div>

		<Separator />

		<!-- Alert dialog -->
		<div class="grid min-w-0 grid-cols-1 gap-6">
			{@render heading(
				'Alert dialog',
				'A question that must be answered before going on, for what cannot be undone. A click outside does not close it.',
				'The focus starts on the answer that does no harm; Escape is the same as that answer.'
			)}
			<div class="flex flex-wrap items-center gap-3">
				<AlertDialog.Root>
					<AlertDialog.Trigger class={buttonVariants({ variant: 'destructive' })}><Trash2 aria-hidden="true" />Delete the draft</AlertDialog.Trigger>
					<AlertDialog.Content>
						<AlertDialog.Header>
							<AlertDialog.Title>Delete the draft of {name}?</AlertDialog.Title>
							<AlertDialog.Description>Every decision made so far goes with it. This cannot be undone.</AlertDialog.Description>
						</AlertDialog.Header>
						<AlertDialog.Footer>
							<AlertDialog.Cancel>Keep it</AlertDialog.Cancel>
							<AlertDialog.Action variant="destructive" onclick={deleteDraft}>Delete</AlertDialog.Action>
						</AlertDialog.Footer>
					</AlertDialog.Content>
				</AlertDialog.Root>
			</div>
			<div inert aria-hidden="true" class="grid min-w-0 gap-2">
				{@render label('Open')}
				<div class="relative grid place-items-center overflow-hidden rounded-lg border border-border bg-background px-4 py-10">
					{@render page()}
					<div class={cn(Dialog.overlayClass, 'absolute z-0')}></div>
					<div class={cn(Dialog.dialogPanel, PICTURE_PANEL)}>
						<div class="flex flex-col gap-2 text-start">
							<p class="heading text-lg leading-tight">Delete the draft of {name}?</p>
							<p class="text-sm text-muted-foreground">Every decision made so far goes with it. This cannot be undone.</p>
						</div>
						<div class="flex flex-wrap-reverse justify-end gap-2">
							<span class={cn(buttonVariants({ variant: 'outline' }), 'border-ring ring-[3px] ring-ring')}>Keep it</span>
							<span class={buttonVariants({ variant: 'destructive' })}>Delete</span>
						</div>
					</div>
				</div>
			</div>
		</div>

		<Separator />

		<!-- Sheet -->
		<div class="grid min-w-0 grid-cols-1 gap-6">
			{@render heading(
				'Sheet',
				'A panel that slides in from an edge: navigation on a phone, filters, the details of something in a list.',
				'It keeps the focus like a dialog; Escape or the x closes it.'
			)}
			<div class="flex flex-wrap items-center gap-2.5">
				<Sheet.Root bind:open={sheetOpen}>
					{#each SIDES as { side, label: text } (side)}
						<Button variant="outline" onclick={() => ((sheetSide = side), (sheetOpen = true))} aria-haspopup="dialog">
							{#if side === 'right'}<PanelLeft aria-hidden="true" class="-scale-x-100" />{:else if side === 'left'}<PanelLeft aria-hidden="true" />{/if}{text}
						</Button>
					{/each}
					<Sheet.Content side={sheetSide}>
						<Sheet.Header>
							<Sheet.Title class="text-lg">{name}</Sheet.Title>
							<Sheet.Description>{copy.headline}</Sheet.Description>
						</Sheet.Header>
						<div class="grid gap-4 px-4">
							<div class="grid gap-2">
								<Label for="{uid}-sheet-name">Name</Label>
								<Input id="{uid}-sheet-name" autocomplete="name" />
							</div>
							<div class="grid gap-2">
								<Label for="{uid}-sheet-email">Email</Label>
								<Input id="{uid}-sheet-email" type="email" autocomplete="email" placeholder={address} />
							</div>
						</div>
						<Sheet.Footer>
							<Button onclick={() => ((sheetOpen = false), toast.success('Saved'))}>{copy.button}</Button>
							<Sheet.Close class={buttonVariants({ variant: 'outline' })}>Close</Sheet.Close>
						</Sheet.Footer>
					</Sheet.Content>
				</Sheet.Root>
			</div>
			<div inert aria-hidden="true" class="grid min-w-0 gap-2">
				{@render label('Open, from the end')}
				<div class="relative h-80 overflow-hidden rounded-lg border border-border bg-background">
					{@render page()}
					<div class={cn(Dialog.overlayClass, 'absolute z-0')}></div>
					<div class={cn(Sheet.sheetVariants({ side: 'right' }), 'absolute inset-y-0 end-0 z-10 w-4/5 max-w-xs')}>
						<div class="flex flex-col gap-1.5 p-4 pe-12">
							<p class="heading text-lg">{name}</p>
							<p class="line-clamp-2 text-sm text-muted-foreground">{copy.headline}</p>
						</div>
						<div class="grid gap-2 px-4">
							<Label>Name</Label>
							<Input tabindex={-1} />
						</div>
						<div class="mt-auto flex flex-col gap-2 p-4">
							<span class={buttonVariants()}>{copy.button}</span>
							<span class={buttonVariants({ variant: 'outline' })}>Close</span>
						</div>
						{@render close()}
					</div>
				</div>
			</div>
		</div>

		<Separator />

		<!-- Popover -->
		<div class="grid min-w-0 grid-cols-1 gap-6">
			{@render heading(
				'Popover',
				'A small panel beside its button with something to do in it. The page stays usable around it.',
				'Enter or Space opens it and moves the focus in; Escape or a click outside closes it.'
			)}
			<div class="flex flex-wrap items-center gap-3">
				<Popover.Root>
					<Popover.Trigger class={buttonVariants({ variant: 'outline' })}><Share2 aria-hidden="true" />Share</Popover.Trigger>
					<Popover.Content align="start" class="grid gap-3">
						<div class="grid gap-1">
							<p class="heading leading-tight">Share {name}</p>
							<p class="text-sm text-muted-foreground">Anyone with the link sees this page.</p>
						</div>
						<div class="flex gap-2">
							<Label for="{uid}-link" class="sr-only">Link</Label>
							<Input id="{uid}-link" value={link} readonly class="h-8 text-xs" onfocus={(event) => event.currentTarget.select()} />
							<Button size="icon-sm" variant="outline" onclick={copyLink} aria-label="Copy the link" class="shrink-0"><Copy aria-hidden="true" /></Button>
						</div>
					</Popover.Content>
				</Popover.Root>
			</div>
			<div inert aria-hidden="true" class="grid min-w-0 gap-2">
				{@render label('Open')}
				<div class="grid justify-items-start gap-1 overflow-hidden">
					<span class={buttonVariants({ variant: 'outline' })}><Share2 />Share</span>
					<div class={cn(Popover.popoverPanel, 'grid max-w-full gap-3')}>
						<div class="grid gap-1">
							<p class="heading leading-tight">Share {name}</p>
							<p class="text-sm text-muted-foreground">Anyone with the link sees this page.</p>
						</div>
						<div class="flex gap-2">
							<Input value="{handle}.com/kit" class="h-8 text-xs" tabindex={-1} />
							<span class={cn(buttonVariants({ variant: 'outline', size: 'icon-sm' }), 'shrink-0')}><Copy /></span>
						</div>
					</div>
				</div>
			</div>
		</div>

		<Separator />

		<!-- Tooltip -->
		<div class="grid min-w-0 grid-cols-1 gap-6">
			{@render heading(
				'Tooltip',
				'The name of a control that only shows an icon. Never the only place something is said: a touch screen hardly shows it.',
				'Shown on hover and on keyboard focus; Escape hides it.'
			)}
			<div class="flex flex-wrap items-center gap-2.5">
				{#each [{ icon: Plus, text: 'Add to the order' }, { icon: Share2, text: `Share ${name}` }, { icon: Settings, text: 'Settings' }] as item (item.text)}
					<Tooltip.Root>
						<Tooltip.Trigger class={buttonVariants({ variant: 'outline', size: 'icon' })} aria-label={item.text}>
							<item.icon aria-hidden="true" />
						</Tooltip.Trigger>
						<Tooltip.Content>{item.text}</Tooltip.Content>
					</Tooltip.Root>
				{/each}
				<Tooltip.Root>
					<Tooltip.Trigger class={buttonVariants({ variant: 'ghost' })}><Info aria-hidden="true" />About {name}</Tooltip.Trigger>
					<Tooltip.Content side="bottom" class="max-w-64">{copy.headline}</Tooltip.Content>
				</Tooltip.Root>
			</div>
			<div inert aria-hidden="true" class="grid min-w-0 gap-2">
				{@render label('Open')}
				<div class="grid justify-items-start gap-1 pt-1">
					<div class="grid justify-items-center">
						<div class={Tooltip.tooltipPanel}>Share {name}</div>
						<svg width="10" height="5" viewBox="0 0 30 10" preserveAspectRatio="none" class="text-foreground">
							<polygon points="0,0 30,0 15,10" fill="currentColor" />
						</svg>
						<span class={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'mt-0.5')}><Share2 /></span>
					</div>
				</div>
			</div>
		</div>

		<Separator />

		<!-- Hover card -->
		<div class="grid min-w-0 grid-cols-1 gap-6">
			{@render heading(
				'Hover card',
				'A look at what a link leads to, before following it. The link must say enough without it.',
				'Shown while the pointer rests on the link or the link has keyboard focus; Escape hides it, Enter follows the link.'
			)}
			<p class="text-sm">
				The story behind
				<HoverCard.Root>
					<HoverCard.Trigger href={at('/kit/story')} class="font-medium text-primary underline underline-offset-4 outline-none focus-visible:rounded-sm focus-visible:ring-[3px] focus-visible:ring-ring">{name}</HoverCard.Trigger>
					<HoverCard.Content align="start">
						{@render card()}
					</HoverCard.Content>
				</HoverCard.Root>
				is on the Story page.
			</p>
			<div inert aria-hidden="true" class="grid min-w-0 gap-2">
				{@render label('Open')}
				<div class={cn(HoverCard.hoverCardPanel, 'max-w-full')}>
					{@render card()}
				</div>
			</div>
		</div>

		<Separator />

		<!-- Toast -->
		<div class="grid min-w-0 grid-cols-1 gap-6">
			{@render heading(
				'Toast',
				'A short note that something happened, in a corner for a few seconds. It never takes the focus, and waits while it is pointed at.',
				'Alt+T moves the focus to the newest toast; Escape closes it and the focus goes back.'
			)}
			<div class="flex flex-wrap items-center gap-2.5">
				{#each TOASTS as item (item.label)}
					<Button variant="outline" onclick={item.show}>{item.label}</Button>
				{/each}
			</div>
			<div inert aria-hidden="true" class="grid min-w-0 gap-2">
				{@render label('Open')}
				<ol class="grid w-full max-w-[22rem] gap-2">
					<Toast title={copy.headline} />
					<Toast title="Saved" description="{name} is up to date." variant="success" />
					<Toast title="That did not work" description="Check the connection and try again." variant="destructive" />
					<Toast title="Moved to the archive" action={{ label: 'Undo', onClick: () => {} }} />
				</ol>
			</div>
		</div>
	</div>
	<Toaster />
</Tooltip.Provider>

{#snippet card()}
	<div class="flex gap-3">
		<span class="grid size-10 shrink-0 place-items-center rounded-full bg-primary font-medium text-primary-foreground" aria-hidden="true">{initial}</span>
		<div class="grid min-w-0 gap-1">
			<p class="heading leading-tight">{name}</p>
			<p class="line-clamp-3 text-sm text-muted-foreground">{copy.headline}</p>
			<p class="text-xs text-muted-foreground">{handle}.com</p>
		</div>
	</div>
{/snippet}

<style>
	/* The pictures of an open overlay are pictures: no pointer either. */
	[inert] {
		pointer-events: none;
	}
</style>
