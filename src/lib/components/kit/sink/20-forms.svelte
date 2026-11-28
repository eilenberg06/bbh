<script lang="ts" module>
	export const section = { id: 'forms', title: 'Forms', order: 20 };
</script>

<script lang="ts">
	import Bold from '@lucide/svelte/icons/letter-b';
	import Bookmark from '@lucide/svelte/icons/bookmark';
	import Check from '@lucide/svelte/icons/check';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import Italic from '@lucide/svelte/icons/italic';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Send from '@lucide/svelte/icons/send';
	import AlignCenter from '@lucide/svelte/icons/text-align-center';
	import AlignEnd from '@lucide/svelte/icons/text-align-end';
	import AlignStart from '@lucide/svelte/icons/text-align-start';
	import Underline from '@lucide/svelte/icons/underline';
	import { tick } from 'svelte';
	import type { Copy } from '#lib/components/brand/kit.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Checkbox } from '#lib/components/ui/checkbox/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import * as RadioGroup from '#lib/components/ui/radio-group/index.ts';
	import * as Select from '#lib/components/ui/select/index.ts';
	import { Separator } from '#lib/components/ui/separator/index.ts';
	import { Slider } from '#lib/components/ui/slider/index.ts';
	import { Switch } from '#lib/components/ui/switch/index.ts';
	import { Textarea } from '#lib/components/ui/textarea/index.ts';
	import { Toggle } from '#lib/components/ui/toggle/index.ts';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.ts';

	/**
	 * The kitchen sink's form controls: checkbox, radio group, switch, select, textarea, slider,
	 * toggle and toggle group, each live and in every state, and then all of them in one form that
	 * checks itself. Laid out with container queries, so it works as wide as the page and as half
	 * of it; every id comes from `$props.id()`, so the light and the dark copy never share one.
	 */
	let { name, copy }: { name: string; copy: Copy } = $props();
	const uid = $props.id();

	/** A short handle for example addresses: "Lumen & Rye" becomes "lumenrye". */
	const handle = $derived(name.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'hello');
	const address = $derived(`hello@${handle}.com`);
	/** The brand's own longer words; a brand just started may have no mission yet. */
	const prose = $derived(copy.body || copy.headline);

	// ---------- checkbox ----------

	const TOPICS = $derived([
		{ id: 'news', title: 'News', note: `When ${name} has something to say.` },
		{ id: 'products', title: 'Something new', note: 'The first to hear of it.' },
		{ id: 'events', title: 'Events', note: 'Only those near you.' }
	]);
	let topics = $state<Record<string, boolean>>({ news: true, products: false, events: false });
	const allTopics = $derived(TOPICS.every((topic) => topics[topic.id]));
	const someTopics = $derived(TOPICS.some((topic) => topics[topic.id]));
	function setAll(value: boolean) {
		for (const topic of TOPICS) topics[topic.id] = value;
	}

	// ---------- radio group ----------

	const RHYTHMS = [
		{ value: 'weekly', title: 'Every week', note: 'A short letter on Fridays.' },
		{ value: 'monthly', title: 'Every month', note: 'Everything at once, on the first.' },
		{ value: 'news', title: 'Only when there is news', note: 'A few times a year.' }
	];
	let rhythm = $state('monthly');
	let plan = $state('year');

	// ---------- switch ----------

	let notify = $state(true);
	let summary = $state(false);

	// ---------- select ----------

	const SUBJECTS = $derived([
		{ group: 'Customers', items: [
			{ value: 'order', label: 'An order' },
			{ value: 'question', label: `A question about ${name}` }
		] },
		{ group: 'Everyone else', items: [
			{ value: 'together', label: `Working with ${name}` },
			{ value: 'press', label: 'Press' },
			{ value: 'jobs', label: 'Jobs (none open right now)', disabled: true },
			{ value: 'other', label: 'Something else' }
		] }
	]);
	const SUBJECT_ITEMS = $derived(SUBJECTS.flatMap((group) => group.items));
	const labelOf = (value: string) => SUBJECT_ITEMS.find((item) => item.value === value)?.label;
	let subject = $state('');
	let size = $state('regular');
	const SIZES = [
		{ value: 'small', label: 'Small' },
		{ value: 'regular', label: 'Regular' },
		{ value: 'large', label: 'Large' }
	];

	// ---------- textarea ----------

	const LIMIT = 280;
	let note = $state('');
	const over = $derived(note.length - LIMIT);

	// ---------- slider ----------

	let people = $state(8);
	let hours = $state([8, 18]);
	const time = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
	const OFTEN = ['Rarely', 'Sometimes', 'Often', 'Every day'];
	let often = $state(1);

	// ---------- toggle and toggle group ----------

	let bookmarked = $state(false);
	let marks = $state<string[]>(['bold']);
	let align = $state('start');
	let range = $state('week');
	let italic = $state(false);

	// ---------- the whole form ----------

	type Field = 'name' | 'email' | 'subject' | 'message' | 'terms';
	let form = $state({ name: '', email: '', subject: '', message: '', answer: 'email', terms: false, news: true });
	let tried = $state(false);
	let sent = $state(false);

	const MESSAGE_LIMIT = 500;
	const problems = $derived.by(() => {
		const found: Partial<Record<Field, string>> = {};
		if (!form.name.trim()) found.name = 'Say who is writing.';
		if (!form.email.trim()) found.email = `${name} needs an address to answer to.`;
		else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) found.email = 'An address needs a name, an @ and a domain.';
		if (!form.subject) found.subject = 'Choose what it is about.';
		if (!form.message.trim()) found.message = 'Write a line or two.';
		else if (form.message.length > MESSAGE_LIMIT) found.message = `Shorten it by ${form.message.length - MESSAGE_LIMIT} characters.`;
		if (!form.terms) found.terms = 'Agree to this to send the message.';
		return found;
	});
	/** Problems are shown once the person has tried to send, not while they are still typing. */
	const shown = $derived(tried ? problems : {});
	const ORDER: Field[] = ['name', 'email', 'subject', 'message', 'terms'];
	const count = $derived(ORDER.filter((field) => problems[field]).length);

	async function send(event: SubmitEvent) {
		event.preventDefault();
		tried = true;
		const first = ORDER.find((field) => problems[field]);
		if (first) {
			await tick();
			document.getElementById(`${uid}-f-${first}`)?.focus();
			return;
		}
		sent = true;
		await tick();
		document.getElementById(`${uid}-f-done`)?.focus();
	}

	async function again() {
		form = { name: '', email: '', subject: '', message: '', answer: 'email', terms: false, news: true };
		tried = false;
		sent = false;
		await tick();
		document.getElementById(`${uid}-f-name`)?.focus();
	}

	const NUMBERS = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];

	// ---------- pictures of a state ----------

	/*
	 * A picture of a state cannot be hovered or focused, so these are the classes each control takes
	 * on in that state (the same as its own `hover:` and `focus-visible:` rules), put on directly.
	 * The live controls above are the real thing to try.
	 */
	const FOCUS = 'border-ring ring-ring/50 ring-[3px]';
	const HOVER = {
		checkboxOff: 'border-muted-foreground bg-accent dark:bg-input/50',
		checkboxOn: 'data-[state=checked]:bg-primary/90 dark:data-[state=checked]:bg-primary/90',
		checkboxMixed: 'data-[state=indeterminate]:bg-primary/90 dark:data-[state=indeterminate]:bg-primary/90',
		radioOff: 'border-muted-foreground bg-accent dark:bg-input/50',
		radioOn: 'bg-accent dark:bg-input/50',
		switchOff: 'data-[state=unchecked]:bg-muted-foreground/50',
		switchOn: 'data-[state=checked]:bg-primary/90',
		select: 'bg-accent/60 dark:bg-input/50',
		toggle: 'bg-muted text-muted-foreground'
	};
	const THUMB_RING = '[&_[data-slot=slider-thumb]]:ring-4';
</script>

{#snippet label(text: string)}
	<p class="eyebrow text-muted-foreground">{text}</p>
{/snippet}

{#snippet heading(title: string, lead: string, id?: string)}
	<div>
		<h3 id={id} class="heading scroll-mt-24 text-lg">{title}</h3>
		<p class="mt-1 text-sm text-muted-foreground">{lead}</p>
	</div>
{/snippet}

{#snippet never()}
	<span class="text-xs text-muted-foreground" title="Acts at once, so it is never invalid">n/a</span>
{/snippet}

<div class="@container grid grid-cols-1 gap-10">
	<!-- Checkbox -->
	<div class="grid grid-cols-1 gap-6">
		{@render heading('Checkbox', 'For a yes or no that waits for a button, or several picks from a list. Space ticks it.')}

		<div class="grid gap-8 @xl:grid-cols-2">
			<fieldset class="grid min-w-0 content-start gap-3">
				<legend class="mb-3 text-sm font-medium">What should {name} write to you about?</legend>
				<div class="flex items-center gap-3">
					<Checkbox
						id="{uid}-all"
						checked={allTopics}
						indeterminate={someTopics && !allTopics}
						onCheckedChange={(value) => setAll(value)}
						aria-controls={TOPICS.map((topic) => `${uid}-topic-${topic.id}`).join(' ')}
					/>
					<Label for="{uid}-all">All of it</Label>
				</div>
				<div class="grid gap-3 ps-7">
					{#each TOPICS as topic (topic.id)}
						<div class="flex items-start gap-3">
							<Checkbox id="{uid}-topic-{topic.id}" bind:checked={topics[topic.id]} aria-describedby="{uid}-topic-{topic.id}-note" />
							<div class="grid gap-1.5">
								<Label for="{uid}-topic-{topic.id}">{topic.title}</Label>
								<p id="{uid}-topic-{topic.id}-note" class="text-sm text-muted-foreground">{topic.note}</p>
							</div>
						</div>
					{/each}
				</div>
			</fieldset>

			<div class="grid min-w-0 content-start gap-3">
				{@render label('As a card')}
				<Label
					for="{uid}-card-check"
					class="items-start gap-3 rounded-lg border-(length:--border-width) border-border p-3 leading-normal font-normal transition-colors hover:bg-accent/50 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5 dark:has-[[data-state=checked]]:bg-primary/10"
				>
					<Checkbox id="{uid}-card-check" checked class="mt-0.5" />
					<span class="grid gap-1">
						<span class="text-sm font-medium">Keep me posted</span>
						<span class="text-sm text-muted-foreground">{copy.headline}</span>
					</span>
				</Label>
				<div class="flex items-center gap-3">
					<Checkbox id="{uid}-check-disabled" disabled />
					<Label for="{uid}-check-disabled">Text messages (not offered yet)</Label>
				</div>
				<div class="flex items-center gap-3">
					<Checkbox id="{uid}-check-disabled-on" disabled checked />
					<Label for="{uid}-check-disabled-on">Order updates (always on)</Label>
				</div>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Radio group -->
	<div class="grid grid-cols-1 gap-6">
		{@render heading('Radio group', 'For exactly one choice of a few, all in view. Tab reaches the group, the arrow keys move inside it.')}

		<div class="grid gap-8 @xl:grid-cols-2">
			<div class="grid min-w-0 content-start gap-3">
				<p id="{uid}-rhythm-label" class="text-sm font-medium">How often should {name} write?</p>
				<RadioGroup.Root bind:value={rhythm} aria-labelledby="{uid}-rhythm-label">
					{#each RHYTHMS as option (option.value)}
						<div class="flex items-start gap-3">
							<RadioGroup.Item value={option.value} id="{uid}-rhythm-{option.value}" aria-describedby="{uid}-rhythm-{option.value}-note" />
							<div class="grid gap-1.5">
								<Label for="{uid}-rhythm-{option.value}">{option.title}</Label>
								<p id="{uid}-rhythm-{option.value}-note" class="text-sm text-muted-foreground">{option.note}</p>
							</div>
						</div>
					{/each}
					<div class="flex items-center gap-3">
						<RadioGroup.Item value="daily" id="{uid}-rhythm-daily" disabled />
						<Label for="{uid}-rhythm-daily">Every day (too much)</Label>
					</div>
				</RadioGroup.Root>
			</div>

			<div class="grid min-w-0 content-start gap-3">
				<p id="{uid}-plan-label" class="text-sm font-medium">As cards</p>
				<RadioGroup.Root bind:value={plan} aria-labelledby="{uid}-plan-label" class="grid gap-3 @md:grid-cols-2 @xl:grid-cols-1 @3xl:grid-cols-2">
					{#each [{ value: 'month', title: 'Monthly', note: 'Stop whenever you like.' }, { value: 'year', title: 'Yearly', note: 'Two months free.' }] as option (option.value)}
						<Label
							for="{uid}-plan-{option.value}"
							class="items-start gap-3 rounded-lg border-(length:--border-width) border-border p-3 leading-normal font-normal transition-colors hover:bg-accent/50 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5 dark:has-[[data-state=checked]]:bg-primary/10"
						>
							<RadioGroup.Item value={option.value} id="{uid}-plan-{option.value}" class="mt-0.5" />
							<span class="grid gap-1">
								<span class="text-sm font-medium">{option.title}</span>
								<span class="text-sm text-muted-foreground">{option.note}</span>
							</span>
						</Label>
					{/each}
				</RadioGroup.Root>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Switch -->
	<div class="grid grid-cols-1 gap-6">
		{@render heading('Switch', 'For a setting that takes effect at once, with no button to confirm it. Space or Enter flips it.')}

		<div class="grid max-w-xl gap-0 rounded-lg border-(length:--border-width) border-border">
			{#each [{ id: 'notify', title: `Messages from ${name}`, note: 'An email when someone answers you.' }, { id: 'summary', title: 'A weekly summary', note: 'Everything that happened, on Mondays.' }] as row, i (row.id)}
				{#if i}<Separator />{/if}
				<div class="flex items-center justify-between gap-4 p-4">
					<div class="grid min-w-0 gap-1.5">
						<Label for="{uid}-switch-{row.id}">{row.title}</Label>
						<p id="{uid}-switch-{row.id}-note" class="text-sm text-muted-foreground">{row.note}</p>
					</div>
					{#if row.id === 'notify'}
						<Switch id="{uid}-switch-notify" bind:checked={notify} aria-describedby="{uid}-switch-notify-note" />
					{:else}
						<Switch id="{uid}-switch-summary" bind:checked={summary} aria-describedby="{uid}-switch-summary-note" />
					{/if}
				</div>
			{/each}
			<Separator />
			<div class="flex items-center justify-between gap-4 p-4">
				<div class="grid min-w-0 gap-1.5">
					<Label for="{uid}-switch-partners">Share with partners</Label>
					<p class="text-sm text-muted-foreground">Not offered yet.</p>
				</div>
				<Switch id="{uid}-switch-partners" disabled />
			</div>
		</div>
		<p class="text-sm text-muted-foreground" aria-live="polite">
			{notify ? 'Messages are on' : 'Messages are off'}, {summary ? 'and the summary comes on Mondays.' : 'and there is no summary.'}
		</p>
	</div>

	<Separator />

	<!-- Select -->
	<div class="grid grid-cols-1 gap-6">
		{@render heading('Select', 'For one choice of many, when they would not all fit in view. Opens with a click, Enter, Space or the arrow keys; typing jumps to a choice.')}

		<div class="grid gap-5 @xl:grid-cols-2">
			<div class="grid min-w-0 content-start gap-2">
				<Label for="{uid}-subject">What is it about?</Label>
				<Select.Root type="single" bind:value={subject} items={SUBJECT_ITEMS}>
					<Select.Trigger id="{uid}-subject" class="w-full" aria-describedby="{uid}-subject-help">
						<span data-slot="select-value">{labelOf(subject) ?? 'Choose a subject'}</span>
					</Select.Trigger>
					<Select.Content>
						{#each SUBJECTS as group, i (group.group)}
							{#if i}<Select.Separator />{/if}
							<Select.Group>
								<Select.GroupHeading>{group.group}</Select.GroupHeading>
								{#each group.items as item (item.value)}
									<Select.Item value={item.value} label={item.label} disabled={item.disabled} />
								{/each}
							</Select.Group>
						{/each}
					</Select.Content>
				</Select.Root>
				<p id="{uid}-subject-help" class="text-sm text-muted-foreground" aria-live="polite">
					{subject ? `${name} passes it to whoever knows most about ${labelOf(subject)?.toLowerCase()}.` : 'So it reaches the right person.'}
				</p>
			</div>
			<div class="grid min-w-0 content-start gap-2">
				<Label for="{uid}-size">Small, with a choice made</Label>
				<Select.Root type="single" bind:value={size} items={SIZES}>
					<Select.Trigger id="{uid}-size" size="sm" class="w-40">
						<span data-slot="select-value">{SIZES.find((item) => item.value === size)?.label}</span>
					</Select.Trigger>
					<Select.Content>
						{#each SIZES as item (item.value)}
							<Select.Item value={item.value} label={item.label} />
						{/each}
					</Select.Content>
				</Select.Root>
			</div>
		</div>

		<!-- The open list, drawn in place, so it can be seen without opening it (and in print). -->
		<div inert aria-hidden="true" class="grid gap-2">
			{@render label('Open')}
			<div class="w-64 max-w-full rounded-md border-(length:--border-width) bg-popover p-1 text-popover-foreground shadow-md">
				<div class="px-2 py-1.5 text-xs text-muted-foreground">{SUBJECTS[0].group}</div>
				<div class="relative flex items-center rounded-sm bg-accent py-1.5 ps-2 pe-8 text-sm text-accent-foreground">
					{SUBJECTS[0].items[0].label}
				</div>
				<div class="relative flex items-center rounded-sm py-1.5 ps-2 pe-8 text-sm">
					<span class="truncate">{SUBJECTS[0].items[1].label}</span>
					<Check class="absolute end-2 size-4 text-muted-foreground" />
				</div>
				<div class="-mx-1 my-1 h-(--border-width) bg-border"></div>
				<div class="px-2 py-1.5 text-xs text-muted-foreground">{SUBJECTS[1].group}</div>
				<div class="flex items-center rounded-sm py-1.5 ps-2 pe-8 text-sm">{SUBJECTS[1].items[1].label}</div>
				<div class="flex items-center rounded-sm py-1.5 ps-2 pe-8 text-sm opacity-50">{SUBJECTS[1].items[2].label}</div>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Textarea -->
	<div class="grid grid-cols-1 gap-6">
		{@render heading('Textarea', 'For more than a line. It grows with what is written; the count says how much room is left.')}

		<div class="grid gap-5 @xl:grid-cols-2">
			<div class="grid min-w-0 content-start gap-2">
				<Label for="{uid}-note">A note for {name}</Label>
				<Textarea
					id="{uid}-note"
					bind:value={note}
					placeholder="What should {name} know?"
					aria-invalid={over > 0 || undefined}
					aria-describedby="{uid}-note-count"
				/>
				<p id="{uid}-note-count" class={['text-sm tabular-nums', over > 0 ? 'text-destructive' : 'text-muted-foreground']} aria-live="polite">
					{over > 0 ? `${over} characters too many; shorten it a little.` : `${LIMIT - note.length} of ${LIMIT} characters left.`}
				</p>
			</div>
			<div class="grid min-w-0 content-start gap-2">
				<Label for="{uid}-note-read">In {name}'s words (read only)</Label>
				<Textarea id="{uid}-note-read" value={prose} readonly />
			</div>
		</div>
	</div>

	<Separator />

	<!-- Slider -->
	<div class="grid grid-cols-1 gap-6">
		{@render heading('Slider', 'For a value in a range, where about right is good enough. The arrow keys move it a step, Page Up and Down further, Home and End to the ends.')}

		<div class="grid gap-8 @xl:grid-cols-2">
			<div class="grid min-w-0 content-start gap-3">
				<div class="flex items-baseline justify-between gap-3">
					<p class="text-sm leading-none font-medium">How many people</p>
					<span class="text-sm text-muted-foreground tabular-nums">{people}</span>
				</div>
				<Slider
					type="single"
					bind:value={people}
					min={1}
					max={40}
					thumbLabels={['How many people']}
					valueText={(value) => `${value} ${value === 1 ? 'person' : 'people'}`}
				/>
			</div>
			<div class="grid min-w-0 content-start gap-3">
				<div class="flex items-baseline justify-between gap-3">
					<p class="text-sm leading-none font-medium">Opening hours</p>
					<span class="text-sm text-muted-foreground tabular-nums">{hours[0] === hours[1] ? 'Closed' : `${time(hours[0])} to ${time(hours[1])}`}</span>
				</div>
				<Slider type="multiple" bind:value={hours} min={0} max={24} thumbLabels={['Opens at', 'Closes at']} valueText={time} />
			</div>
			<div class="grid min-w-0 content-start gap-3">
				<p class="text-sm leading-none font-medium">How often you would use {name}</p>
				<Slider type="single" bind:value={often} min={0} max={OFTEN.length - 1} step={1} thumbLabels={[`How often you would use ${name}`]} valueText={(value) => OFTEN[value]} />
				<div class="flex justify-between text-xs text-muted-foreground" aria-hidden="true">
					{#each OFTEN as word, i (word)}
						<span class={i === often ? 'font-medium text-foreground' : ''}>{word}</span>
					{/each}
				</div>
			</div>
			<div class="grid min-w-0 content-start gap-3">
				<p class="text-sm leading-none font-medium text-muted-foreground">Disabled</p>
				<Slider type="single" value={30} disabled thumbLabels={['Disabled']} />
			</div>
		</div>
	</div>

	<Separator />

	<!-- Toggle and toggle group -->
	<div class="grid grid-cols-1 gap-6">
		{@render heading('Toggle and toggle group', 'A button that stays pressed. In a group, one or several can be on; the arrow keys move between them.')}

		<div class="grid gap-8 @2xl:grid-cols-2">
			<div class="grid min-w-0 content-start gap-4">
				{@render label('Toggles')}
				<div class="flex flex-wrap items-center gap-2">
					<Toggle bind:pressed={italic} aria-label="Italic"><Italic aria-hidden="true" /></Toggle>
					<Toggle variant="outline" bind:pressed={bookmarked}>
						<Bookmark aria-hidden="true" class={bookmarked ? 'fill-current' : ''} />{bookmarked ? 'Kept' : 'Keep'}
					</Toggle>
					<Separator orientation="vertical" class="mx-1 !min-h-6" />
					<Toggle size="sm" variant="outline" aria-label="Underline, small"><Underline aria-hidden="true" /></Toggle>
					<Toggle variant="outline" aria-label="Underline"><Underline aria-hidden="true" /></Toggle>
					<Toggle size="lg" variant="outline" aria-label="Underline, large"><Underline aria-hidden="true" /></Toggle>
					<Toggle disabled aria-label="Underline (disabled)"><Underline aria-hidden="true" /></Toggle>
				</div>

				{@render label('Groups')}
				<div class="flex flex-wrap items-center gap-3">
					<ToggleGroup.Root type="multiple" bind:value={marks} variant="outline" aria-label="Text style">
						<ToggleGroup.Item value="bold" aria-label="Bold"><Bold aria-hidden="true" /></ToggleGroup.Item>
						<ToggleGroup.Item value="italic" aria-label="Italic"><Italic aria-hidden="true" /></ToggleGroup.Item>
						<ToggleGroup.Item value="underline" aria-label="Underline"><Underline aria-hidden="true" /></ToggleGroup.Item>
					</ToggleGroup.Root>
					<ToggleGroup.Root type="single" bind:value={align} spacing={1} aria-label="Alignment">
						<ToggleGroup.Item value="start" aria-label="Align to the start"><AlignStart aria-hidden="true" /></ToggleGroup.Item>
						<ToggleGroup.Item value="center" aria-label="Centre"><AlignCenter aria-hidden="true" /></ToggleGroup.Item>
						<ToggleGroup.Item value="end" aria-label="Align to the end"><AlignEnd aria-hidden="true" /></ToggleGroup.Item>
					</ToggleGroup.Root>
				</div>
				<div class="flex flex-wrap items-center gap-3">
					<ToggleGroup.Root type="single" bind:value={range} variant="outline" size="sm" aria-label="Period">
						<ToggleGroup.Item value="day">Day</ToggleGroup.Item>
						<ToggleGroup.Item value="week">Week</ToggleGroup.Item>
						<ToggleGroup.Item value="month">Month</ToggleGroup.Item>
					</ToggleGroup.Root>
					<ToggleGroup.Root type="single" value="week" variant="outline" size="sm" disabled aria-label="Period (disabled)">
						<ToggleGroup.Item value="day">Day</ToggleGroup.Item>
						<ToggleGroup.Item value="week">Week</ToggleGroup.Item>
					</ToggleGroup.Root>
				</div>
			</div>

			<!-- What the toggles do, so pressing one shows something. -->
			<div class="grid min-w-0 content-start gap-2">
				{@render label('What they do')}
				<div class="rounded-lg border-(length:--border-width) border-border bg-card p-4 text-card-foreground">
					<p
						class={[
							'heading text-lg/7 break-words',
							marks.includes('bold') && 'font-bold!',
							(marks.includes('italic') || italic) && 'italic',
							marks.includes('underline') && 'underline underline-offset-4',
							align === 'center' ? 'text-center' : align === 'end' ? 'text-end' : 'text-start'
						]}
					>
						{copy.headline}
					</p>
					<p class="mt-2 text-sm text-muted-foreground" aria-live="polite">
						Showing one {range}{bookmarked ? ', kept for later' : ''}.
					</p>
				</div>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Every state, side by side -->
	<div class="grid grid-cols-1 gap-6">
		{@render heading('States', 'Each control at rest, under the pointer, focused from the keyboard, switched off, and when what it holds is wrong.')}

		<div class="-mx-1 overflow-x-auto px-1 pb-1">
			<table class="w-full min-w-[36rem] border-separate border-spacing-y-2 text-start text-sm">
				<thead>
					<tr class="text-muted-foreground">
						<th scope="col" class="eyebrow pe-3 text-start font-medium"><span class="sr-only">Control</span></th>
						<th scope="col" class="eyebrow pe-3 text-start font-medium">Rest</th>
						<th scope="col" class="eyebrow pe-3 text-start font-medium">Hover</th>
						<th scope="col" class="eyebrow pe-3 text-start font-medium">Focus</th>
						<th scope="col" class="eyebrow pe-3 text-start font-medium">Disabled</th>
						<th scope="col" class="eyebrow text-start font-medium">Invalid</th>
					</tr>
				</thead>
				<!-- Pictures of a state: inert, so the keyboard and a screen reader only meet the live controls above. -->
				<tbody inert>
					<tr>
						<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">Checkbox</th>
						<td class="pe-3"><Checkbox /></td>
						<td class="pe-3"><Checkbox class={HOVER.checkboxOff} /></td>
						<td class="pe-3"><Checkbox class={FOCUS} /></td>
						<td class="pe-3"><Checkbox disabled /></td>
						<td><Checkbox aria-invalid="true" /></td>
					</tr>
					<tr>
						<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">Checked</th>
						<td class="pe-3"><Checkbox checked /></td>
						<td class="pe-3"><Checkbox checked class={HOVER.checkboxOn} /></td>
						<td class="pe-3"><Checkbox checked class={FOCUS} /></td>
						<td class="pe-3"><Checkbox checked disabled /></td>
						<td><Checkbox checked aria-invalid="true" /></td>
					</tr>
					<tr>
						<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">Mixed</th>
						<td class="pe-3"><Checkbox indeterminate /></td>
						<td class="pe-3"><Checkbox indeterminate class={HOVER.checkboxMixed} /></td>
						<td class="pe-3"><Checkbox indeterminate class={FOCUS} /></td>
						<td class="pe-3"><Checkbox indeterminate disabled /></td>
						<td><Checkbox indeterminate aria-invalid="true" /></td>
					</tr>
					{#each [{ title: 'Radio', value: '' }, { title: 'Radio, chosen', value: 'on' }] as row (row.title)}
						<tr>
							<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">{row.title}</th>
							{#each ['rest', 'hover', 'focus', 'disabled', 'invalid'] as state (state)}
								<td class={state === 'invalid' ? '' : 'pe-3'}>
									<RadioGroup.Root value={row.value} disabled={state === 'disabled'} aria-label={row.title}>
										<RadioGroup.Item
											value="on"
											aria-invalid={state === 'invalid' || undefined}
											class={state === 'hover' ? (row.value ? HOVER.radioOn : HOVER.radioOff) : state === 'focus' ? FOCUS : ''}
										/>
									</RadioGroup.Root>
								</td>
							{/each}
						</tr>
					{/each}
					{#each [{ title: 'Switch', on: false }, { title: 'Switch, on', on: true }] as row (row.title)}
						<tr>
							<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">{row.title}</th>
							<td class="pe-3"><Switch checked={row.on} /></td>
							<td class="pe-3"><Switch checked={row.on} class={row.on ? HOVER.switchOn : HOVER.switchOff} /></td>
							<td class="pe-3"><Switch checked={row.on} class={FOCUS} /></td>
							<td class="pe-3"><Switch checked={row.on} disabled /></td>
							<td>{@render never()}</td>
						</tr>
					{/each}
					<tr>
						<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">Select</th>
						{#each ['rest', 'hover', 'focus', 'disabled', 'invalid'] as state (state)}
							<td class={state === 'invalid' ? '' : 'pe-3'}>
								<Select.Root type="single" value="press" disabled={state === 'disabled'}>
									<Select.Trigger
										size="sm"
										class={['w-24', state === 'hover' && HOVER.select, state === 'focus' && FOCUS]}
										aria-invalid={state === 'invalid' || undefined}
									>
										<span data-slot="select-value">Press</span>
									</Select.Trigger>
								</Select.Root>
							</td>
						{/each}
					</tr>
					<tr>
						<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">Textarea</th>
						{#each ['rest', 'hover', 'focus', 'disabled', 'invalid'] as state (state)}
							<td class={state === 'invalid' ? '' : 'pe-3'}>
								<Textarea
									value={handle}
									rows={1}
									class={['min-h-0 w-24 resize-none py-1.5', state === 'focus' && FOCUS]}
									disabled={state === 'disabled'}
									aria-invalid={state === 'invalid' || undefined}
									aria-label="Textarea, {state}"
								/>
							</td>
						{/each}
					</tr>
					{#each [{ title: 'Toggle', on: false }, { title: 'Toggle, on', on: true }] as row (row.title)}
						<tr>
							<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">{row.title}</th>
							<td class="pe-3"><Toggle size="sm" pressed={row.on} aria-label="Bold"><Bold aria-hidden="true" /></Toggle></td>
							<td class="pe-3"><Toggle size="sm" pressed={row.on} class={row.on ? '' : HOVER.toggle} aria-label="Bold"><Bold aria-hidden="true" /></Toggle></td>
							<td class="pe-3"><Toggle size="sm" pressed={row.on} class={FOCUS} aria-label="Bold"><Bold aria-hidden="true" /></Toggle></td>
							<td class="pe-3"><Toggle size="sm" pressed={row.on} disabled aria-label="Bold"><Bold aria-hidden="true" /></Toggle></td>
							<td>{@render never()}</td>
						</tr>
					{/each}
					<tr>
						<th scope="row" class="pe-3 text-start font-normal whitespace-nowrap text-muted-foreground">Slider</th>
						<td class="pe-3"><Slider type="single" value={40} class="w-20" /></td>
						<td class="pe-3"><Slider type="single" value={40} class="w-20 {THUMB_RING}" /></td>
						<td class="pe-3"><Slider type="single" value={40} class="w-20 {THUMB_RING}" /></td>
						<td class="pe-3"><Slider type="single" value={40} class="w-20" disabled /></td>
						<td>{@render never()}</td>
					</tr>
				</tbody>
			</table>
		</div>
		<p class="text-sm text-muted-foreground">
			A switch, a toggle and a slider act at once and cannot hold a wrong value, so they have no invalid state. A textarea looks the same
			under the pointer as at rest, like the input.
		</p>
	</div>

	<Separator />

	<!-- All together -->
	<div class="grid grid-cols-1 gap-6">
		{@render heading('All together', 'A form that checks itself when it is sent: what is wrong is marked, said below the field in words that say what to do, and the first such field gets the focus.')}

		<Card.Root class="max-w-2xl">
			<Card.Header>
				<Card.Title class="heading text-lg/6">Write to {name}</Card.Title>
				<Card.Description>{copy.headline}</Card.Description>
			</Card.Header>
			<Card.Content>
				{#if sent}
					<div id="{uid}-f-done" tabindex="-1" class="grid justify-items-start gap-3 rounded-lg bg-muted p-4 outline-none" role="status">
						<p class="flex items-center gap-2 font-medium"><CircleCheck aria-hidden="true" class="size-4 text-primary" />Sent. Thank you, {form.name.trim()}.</p>
						<p class="text-sm text-muted-foreground">
							{name} answers {form.answer === 'phone' ? 'by phone' : `at ${form.email}`} about {labelOf(form.subject)?.toLowerCase()}. Nothing
							was really sent: this is the kitchen sink.
						</p>
						<Button variant="outline" size="sm" onclick={again}><RotateCcw aria-hidden="true" />Write another</Button>
					</div>
				{:else}
					<form class="grid gap-5" novalidate onsubmit={send}>
						<div class="grid gap-5 @xl:grid-cols-2">
							<div class="grid min-w-0 content-start gap-2">
								<Label for="{uid}-f-name">Name</Label>
								<Input
									id="{uid}-f-name"
									name="name"
									autocomplete="name"
									required
									bind:value={form.name}
									aria-invalid={shown.name ? true : undefined}
									aria-describedby={shown.name ? `${uid}-f-name-error` : undefined}
								/>
								{#if shown.name}<p id="{uid}-f-name-error" class="text-sm text-destructive">{shown.name}</p>{/if}
							</div>
							<div class="grid min-w-0 content-start gap-2">
								<Label for="{uid}-f-email">Email</Label>
								<Input
									id="{uid}-f-email"
									name="email"
									type="email"
									autocomplete="email"
									placeholder={address}
									required
									bind:value={form.email}
									aria-invalid={shown.email ? true : undefined}
									aria-describedby={shown.email ? `${uid}-f-email-error` : undefined}
								/>
								{#if shown.email}<p id="{uid}-f-email-error" class="text-sm text-destructive">{shown.email}</p>{/if}
							</div>
						</div>

						<div class="grid min-w-0 content-start gap-2">
							<Label for="{uid}-f-subject">What it is about</Label>
							<Select.Root type="single" name="subject" required bind:value={form.subject} items={SUBJECT_ITEMS}>
								<Select.Trigger
									id="{uid}-f-subject"
									class="w-full"
									aria-invalid={shown.subject ? true : undefined}
									aria-describedby={shown.subject ? `${uid}-f-subject-error` : undefined}
								>
									<span data-slot="select-value">{labelOf(form.subject) ?? 'Choose a subject'}</span>
								</Select.Trigger>
								<Select.Content>
									{#each SUBJECTS as group, i (group.group)}
										{#if i}<Select.Separator />{/if}
										<Select.Group>
											<Select.GroupHeading>{group.group}</Select.GroupHeading>
											{#each group.items as item (item.value)}
												<Select.Item value={item.value} label={item.label} disabled={item.disabled} />
											{/each}
										</Select.Group>
									{/each}
								</Select.Content>
							</Select.Root>
							{#if shown.subject}<p id="{uid}-f-subject-error" class="text-sm text-destructive">{shown.subject}</p>{/if}
						</div>

						<div class="grid min-w-0 content-start gap-2">
							<Label for="{uid}-f-message">Message</Label>
							<Textarea
								id="{uid}-f-message"
								name="message"
								required
								rows={4}
								placeholder="What should {name} know?"
								bind:value={form.message}
								aria-invalid={shown.message ? true : undefined}
								aria-describedby="{uid}-f-message-help"
							/>
							<p id="{uid}-f-message-help" class={['text-sm', shown.message ? 'text-destructive' : 'text-muted-foreground tabular-nums']}>
								{shown.message ?? `${Math.max(0, MESSAGE_LIMIT - form.message.length)} of ${MESSAGE_LIMIT} characters left.`}
							</p>
						</div>

						<div class="grid min-w-0 content-start gap-3">
							<p id="{uid}-f-answer-label" class="text-sm leading-none font-medium">How should {name} answer?</p>
							<RadioGroup.Root name="answer" bind:value={form.answer} aria-labelledby="{uid}-f-answer-label" class="flex flex-wrap gap-x-6 gap-y-3">
								{#each [{ value: 'email', title: 'By email' }, { value: 'phone', title: 'By phone' }] as option (option.value)}
									<div class="flex items-center gap-3">
										<RadioGroup.Item value={option.value} id="{uid}-f-answer-{option.value}" />
										<Label for="{uid}-f-answer-{option.value}">{option.title}</Label>
									</div>
								{/each}
							</RadioGroup.Root>
						</div>

						<div class="flex items-center justify-between gap-4">
							<Label for="{uid}-f-news" class="leading-normal">Also send me news from {name}</Label>
							<Switch id="{uid}-f-news" name="news" bind:checked={form.news} />
						</div>

						<div class="grid gap-2">
							<div class="flex items-start gap-3">
								<Checkbox
									id="{uid}-f-terms"
									name="terms"
									required
									bind:checked={form.terms}
									aria-invalid={shown.terms ? true : undefined}
									aria-describedby={shown.terms ? `${uid}-f-terms-error` : undefined}
								/>
								<Label for="{uid}-f-terms" class="leading-normal">{name} may keep my message to answer it.</Label>
							</div>
							{#if shown.terms}<p id="{uid}-f-terms-error" class="ps-7 text-sm text-destructive">{shown.terms}</p>{/if}
						</div>

						<div class="flex flex-wrap items-center gap-3">
							<Button type="submit"><Send aria-hidden="true" />Send</Button>
							<p id="{uid}-f-status" class={['text-sm', tried && count ? 'text-destructive' : 'text-muted-foreground']} aria-live="polite">
								{#if tried && count}
									{NUMBERS[count] ?? count} {count === 1 ? 'thing needs' : 'things need'} a look.
								{:else}
									Try sending it empty to see the errors.
								{/if}
							</p>
						</div>
					</form>
				{/if}
			</Card.Content>
		</Card.Root>
	</div>
</div>

<style>
	/* The pictures of a state are pictures: no pointer either, or "Hover" would change on hover. */
	[inert] {
		pointer-events: none;
	}
</style>
