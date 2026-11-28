<script lang="ts" module>
	export const section = { id: 'data', title: 'Data and feedback', order: 50 };
</script>

<script lang="ts">
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowUpDown from '@lucide/svelte/icons/arrow-up-down';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import Info from '@lucide/svelte/icons/info';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Upload from '@lucide/svelte/icons/upload';
	import WifiOff from '@lucide/svelte/icons/wifi-off';
	import { onDestroy } from 'svelte';
	import { page } from '$app/state';
	import type { Copy } from '#lib/components/brand/kit.ts';
	import * as Alert from '#lib/components/ui/alert/index.ts';
	import * as Avatar from '#lib/components/ui/avatar/index.ts';
	import { Badge, type BadgeVariant } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Chart from '#lib/components/ui/chart/index.ts';
	import { Checkbox } from '#lib/components/ui/checkbox/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { Progress } from '#lib/components/ui/progress/index.ts';
	import { ScrollArea } from '#lib/components/ui/scroll-area/index.ts';
	import { Separator } from '#lib/components/ui/separator/index.ts';
	import { Skeleton } from '#lib/components/ui/skeleton/index.ts';
	import { Switch } from '#lib/components/ui/switch/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';

	/**
	 * The kitchen sink's data and feedback: table, avatar, progress, skeleton, alert, scroll area
	 * and the three hand-made charts, each live and in its states, in the brand's words. The
	 * orders, people and numbers are made up and say so. People get initials, never an invented
	 * photo; the brand itself gets its logo where it has one. Laid out with container queries, so
	 * it works as wide as the page and as half of it.
	 */
	let { name, copy }: { name: string; copy: Copy } = $props();
	const uid = $props.id();

	/** The chosen logo, from the kit's layout data, as a `data:` address for an `<img>`; none before a logo is chosen. */
	const logo = $derived(typeof page.data?.logo === 'string' && page.data.logo.startsWith('data:image/') ? page.data.logo : null);
	const handle = $derived(name.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'hello');

	// ---------- table ----------

	type Status = 'Paid' | 'Pending' | 'Refunded' | 'Failed';
	type Order = { id: string; customer: string; placed: string; status: Status; total: number };

	/** Made-up orders: plausible for a small business, and said to be samples wherever they show. */
	const ORDERS: Order[] = [
		{ id: '1048', customer: 'Mira Okafor', placed: '2026-11-27', status: 'Paid', total: 64.5 },
		{ id: '1047', customer: 'Jonas Weber', placed: '2026-11-27', status: 'Pending', total: 129 },
		{ id: '1046', customer: 'Aiko Tanaka', placed: '2026-11-26', status: 'Paid', total: 38.2 },
		{ id: '1045', customer: 'Lucía Romero', placed: '2026-11-25', status: 'Refunded', total: 52 },
		{ id: '1044', customer: 'Samuel Mensah', placed: '2026-11-24', status: 'Failed', total: 210.75 },
		{ id: '1043', customer: 'Priya Nair', placed: '2026-11-22', status: 'Paid', total: 17.9 }
	];

	const STATUS: Record<Status, { variant: BadgeVariant; icon?: typeof CircleCheck }> = {
		Paid: { variant: 'default', icon: CircleCheck },
		Pending: { variant: 'outline' },
		Refunded: { variant: 'secondary', icon: RotateCcw },
		Failed: { variant: 'destructive', icon: CircleAlert }
	};

	const money = new Intl.NumberFormat('en', { style: 'currency', currency: 'EUR' });
	// In UTC, so the server and the browser write the same day.
	const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

	type SortKey = 'customer' | 'placed' | 'total';
	let sortKey = $state<SortKey>('placed');
	let ascending = $state(false);

	const sorted = $derived(
		[...ORDERS].sort((a, b) => {
			const by = sortKey === 'total' ? a.total - b.total : a[sortKey].localeCompare(b[sortKey]) || a.id.localeCompare(b.id);
			return ascending ? by : -by;
		})
	);

	function sortBy(key: SortKey) {
		if (sortKey === key) ascending = !ascending;
		else {
			sortKey = key;
			// Names read best from A, numbers and dates from the most.
			ascending = key === 'customer';
		}
	}

	const sortOf = (key: SortKey) => (sortKey === key ? (ascending ? 'ascending' : 'descending') : undefined);

	let selected = $state<string[]>([]);
	const allSelected = $derived(selected.length === ORDERS.length);
	const someSelected = $derived(selected.length > 0 && !allSelected);
	const selectedTotal = $derived(ORDERS.filter((order) => selected.includes(order.id)).reduce((sum, order) => sum + order.total, 0));
	const toggle = (id: string, on: boolean) => (selected = on ? [...new Set([...selected, id])] : selected.filter((other) => other !== id));

	// ---------- avatars ----------

	const PEOPLE = ['Mira Okafor', 'Jonas Weber', 'Aiko Tanaka', 'Lucía Romero', 'Samuel Mensah', 'Priya Nair', 'Tomasz Kowalski'];
	const SHOWN_PEOPLE = 4;
	const SIZES = [
		{ title: 'Small', class: 'size-6 text-[10px]' },
		{ title: 'Default', class: 'size-8' },
		{ title: 'Large', class: 'size-10 text-sm' },
		{ title: 'Extra large', class: 'size-14 text-base' }
	];
	// A data address that is not a picture: it fails at once, without asking any server, to show the fallback.
	const BROKEN = 'data:image/png;base64,';

	// ---------- progress ----------

	let uploaded = $state<number | null>(null);
	let timer: ReturnType<typeof setInterval> | undefined;

	function upload() {
		clearInterval(timer);
		uploaded = 0;
		timer = setInterval(() => {
			uploaded = Math.min(100, (uploaded ?? 0) + 6 + Math.round(Math.random() * 14));
			if (uploaded >= 100) clearInterval(timer);
		}, 450);
	}

	// ---------- skeleton ----------

	let reloading = $state(false);
	let reloadTimer: ReturnType<typeof setTimeout> | undefined;

	function reload() {
		clearTimeout(reloadTimer);
		reloading = true;
		reloadTimer = setTimeout(() => (reloading = false), 1800);
	}

	// ---------- alerts ----------

	let offline = $state(false);

	onDestroy(() => {
		clearInterval(timer);
		clearTimeout(reloadTimer);
	});

	// ---------- scroll area ----------

	const ACTIVITY = [
		{ at: '09:42', who: 'Mira Okafor', what: 'placed order 1048' },
		{ at: '09:15', who: 'Jonas Weber', what: 'asked about delivery' },
		{ at: '08:58', who: 'Aiko Tanaka', what: 'left a review: five stars' },
		{ at: '08:31', who: 'Lucía Romero', what: 'was refunded for order 1045' },
		{ at: '08:02', who: 'Samuel Mensah', what: 'could not pay for order 1044' },
		{ at: 'Yesterday', who: 'Priya Nair', what: 'signed up for the newsletter' },
		{ at: 'Yesterday', who: 'Tomasz Kowalski', what: 'shared the kit' },
		{ at: 'Yesterday', who: 'Mira Okafor', what: 'updated her address' },
		{ at: 'Tuesday', who: 'Jonas Weber', what: 'placed order 1039' },
		{ at: 'Tuesday', who: 'Aiko Tanaka', what: 'placed order 1038' },
		{ at: 'Monday', who: 'Priya Nair', what: 'asked for an invoice' },
		{ at: 'Monday', who: 'Samuel Mensah', what: 'placed order 1036' }
	];

	// ---------- charts (made up) ----------

	const CHANNELS: Chart.ChartSeries[] = [
		{ key: 'online', label: 'Online' },
		{ key: 'person', label: 'In person' },
		{ key: 'phone', label: 'By phone' }
	];
	const MONTHS: Chart.Datum[] = [
		{ month: 'Jun', online: 142, person: 96, phone: 31 },
		{ month: 'Jul', online: 168, person: 88, phone: 27 },
		{ month: 'Aug', online: 151, person: 74, phone: 22 },
		{ month: 'Sep', online: 189, person: 103, phone: 35 },
		{ month: 'Oct', online: 214, person: 117, phone: 29 },
		{ month: 'Nov', online: 236, person: 109, phone: 24 }
	];

	const YEARS: Chart.ChartSeries[] = [
		{ key: 'now', label: 'This year' },
		{ key: 'before', label: 'Last year' }
	];
	const WEEKS: Chart.Datum[] = [
		[820, 640],
		[910, 702],
		[870, 690],
		[1040, 744],
		[1120, 810],
		[990, 798],
		[1210, 862],
		[1340, 905],
		[1290, 931],
		[1460, 960],
		[1520, 1012],
		[1610, 1048]
	].map(([now, before], i) => ({ week: `W${36 + i}`, now, before }));

	const HEARD: Chart.Slice[] = [
		{ label: 'A friend', value: 412 },
		{ label: 'Search', value: 268 },
		{ label: 'Social media', value: 174 },
		{ label: 'Newsletter', value: 96 },
		{ label: 'An event', value: 50 }
	];

	let numbersBar = $state(false);
	let numbersLine = $state(false);
	let numbersDonut = $state(false);
</script>

{#snippet label(text: string)}
	<p class="eyebrow text-muted-foreground">{text}</p>
{/snippet}

{#snippet heading(title: string, about: string)}
	<div>
		<h3 class="heading text-lg">{title}</h3>
		<p class="mt-1 text-sm text-muted-foreground">{about}</p>
	</div>
{/snippet}

{#snippet person(who: string, size = '')}
	<Avatar.Root class={size}>
		<Avatar.Fallback>{Avatar.initialsOf(who)}</Avatar.Fallback>
	</Avatar.Root>
{/snippet}

<!-- The brand's own avatar: its logo where it has one, otherwise its initials on the brand colour. -->
{#snippet brand(size = '')}
	<Avatar.Root class={size}>
		{#if logo}<Avatar.Image src={logo} alt={name} class="bg-card object-contain p-[12%]" />{/if}
		<Avatar.Fallback class="bg-primary text-primary-foreground">{Avatar.initialsOf(name)}</Avatar.Fallback>
	</Avatar.Root>
{/snippet}

{#snippet sortHead(key: SortKey, text: string, end = false)}
	<Table.Head scope="col" aria-sort={sortOf(key) ?? 'none'} class={end ? 'text-end' : ''}>
		<Button variant="ghost" size="sm" class={['h-8 px-2', end ? '-me-2' : '-ms-2']} onclick={() => sortBy(key)}>
			{text}
			{#if sortOf(key) === 'ascending'}<ArrowUp aria-hidden="true" />{:else if sortOf(key) === 'descending'}<ArrowDown aria-hidden="true" />{:else}<ArrowUpDown
					aria-hidden="true"
					class="opacity-50"
				/>{/if}
			<span class="sr-only">{sortOf(key) ? `, sorted ${sortOf(key)}` : ', sort'}</span>
		</Button>
	</Table.Head>
{/snippet}

<div class="@container grid grid-cols-1 gap-10">
	<!-- Table -->
	<div class="grid min-w-0 grid-cols-1 gap-6">
		{@render heading('Table', 'Rows of the same kind, to compare and to act on. Numbers line up on the right; a table wider than its column scrolls inside itself.')}

		<div class="grid min-w-0 gap-3">
			<div class="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
				<p class="text-sm text-muted-foreground" aria-live="polite">
					{#if selected.length}
						{selected.length} of {ORDERS.length} selected, {money.format(selectedTotal)}
					{:else}
						Click a column's name to sort by it.
					{/if}
				</p>
				{#if selected.length}
					<Button size="sm" variant="outline" onclick={() => (selected = [])}>Clear the selection</Button>
				{/if}
			</div>
			<div class="min-w-0 rounded-lg border-(length:--border-width) bg-card text-card-foreground">
				<Table.Root label="Orders" class="min-w-[40rem]">
					<Table.Caption class="mb-3 px-3 text-start text-xs">Sample orders at {name}: made-up people and numbers, to show the table.</Table.Caption>
					<Table.Header>
						<Table.Row class="hover:bg-transparent">
							<Table.Head scope="col" class="w-10 ps-3">
								<Checkbox
									checked={allSelected}
									indeterminate={someSelected}
									onCheckedChange={(on) => (selected = on ? ORDERS.map((order) => order.id) : [])}
									aria-label="Select every order"
								/>
							</Table.Head>
							<Table.Head scope="col">Order</Table.Head>
							{@render sortHead('customer', 'Customer')}
							{@render sortHead('placed', 'Placed')}
							<Table.Head scope="col">Status</Table.Head>
							{@render sortHead('total', 'Total', true)}
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each sorted as order (order.id)}
							{@const on = selected.includes(order.id)}
							{@const status = STATUS[order.status]}
							<Table.Row data-state={on ? 'selected' : undefined}>
								<Table.Cell class="ps-3">
									<Checkbox checked={on} onCheckedChange={(value) => toggle(order.id, value)} aria-label="Select order {order.id}" />
								</Table.Cell>
								<Table.Cell class="font-mono text-xs text-muted-foreground">#{order.id}</Table.Cell>
								<Table.Cell>
									<span class="flex items-center gap-2.5">
										{@render person(order.customer, 'size-7')}
										<span class="font-medium">{order.customer}</span>
									</span>
								</Table.Cell>
								<Table.Cell class="text-muted-foreground"><time datetime={order.placed}>{day.format(new Date(order.placed))}</time></Table.Cell>
								<Table.Cell>
									<Badge variant={status.variant}>
										{#if status.icon}<status.icon aria-hidden="true" />{/if}{order.status}
									</Badge>
								</Table.Cell>
								<Table.Cell class="pe-3 text-end tabular-nums">{money.format(order.total)}</Table.Cell>
							</Table.Row>
						{/each}
					</Table.Body>
					<Table.Footer>
						<Table.Row class="hover:bg-transparent">
							<Table.Cell colspan={5} class="ps-3">{ORDERS.length} orders</Table.Cell>
							<Table.Cell class="pe-3 text-end tabular-nums">{money.format(ORDERS.reduce((sum, order) => sum + order.total, 0))}</Table.Cell>
						</Table.Row>
					</Table.Footer>
				</Table.Root>
			</div>
		</div>

		<div class="grid min-w-0 gap-3">
			{@render label('Empty')}
			<div class="min-w-0 rounded-lg border-(length:--border-width) bg-card text-card-foreground">
				<Table.Root label="Orders, none yet">
					<Table.Header>
						<Table.Row class="hover:bg-transparent">
							<Table.Head scope="col" class="ps-3">Order</Table.Head>
							<Table.Head scope="col">Customer</Table.Head>
							<Table.Head scope="col" class="pe-3 text-end">Total</Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						<Table.Row class="hover:bg-transparent">
							<Table.Cell colspan={3} class="py-10 text-center whitespace-normal">
								<p class="font-medium">No orders yet</p>
								<p class="mt-1 text-sm text-muted-foreground">They show here as they come in.</p>
							</Table.Cell>
						</Table.Row>
					</Table.Body>
				</Table.Root>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Avatar -->
	<div class="grid min-w-0 grid-cols-1 gap-6">
		{@render heading('Avatar', 'Who did something, at a glance. People get their initials; the brand gets its logo where it has one.')}
		<div class="grid grid-cols-1 gap-6 @xl:grid-cols-2">
			<div class="grid content-start gap-3">
				{@render label('Sizes')}
				<div class="flex flex-wrap items-end gap-3">
					{#each SIZES as size (size.title)}
						<span class="grid justify-items-center gap-1.5">
							{@render person(PEOPLE[0], size.class)}
							<span class="text-xs text-muted-foreground">{size.title}</span>
						</span>
					{/each}
				</div>
			</div>
			<div class="grid content-start gap-3">
				{@render label(logo ? 'The brand, with its logo' : 'The brand, before it has a logo')}
				<div class="flex flex-wrap items-end gap-3">
					{#each SIZES as size (size.title)}{@render brand(size.class)}{/each}
				</div>
			</div>
			<div class="grid content-start gap-3">
				{@render label('A group')}
				<div class="flex items-center gap-3">
					<div class="flex -space-x-2">
						{#each PEOPLE.slice(0, SHOWN_PEOPLE) as who (who)}
							{@render person(who, 'ring-2 ring-background')}
						{/each}
						<span class="relative flex size-8 items-center justify-center rounded-full bg-secondary text-xs font-medium text-secondary-foreground ring-2 ring-background">
							+{PEOPLE.length - SHOWN_PEOPLE}
						</span>
					</div>
					<p class="text-sm text-muted-foreground">{PEOPLE.length} people follow {name}</p>
				</div>
			</div>
			<div class="grid content-start gap-3">
				{@render label('A picture that does not load')}
				<div class="flex items-center gap-3">
					<Avatar.Root class="size-10">
						<Avatar.Image src={BROKEN} alt="" />
						<Avatar.Fallback class="text-sm">{Avatar.initialsOf(PEOPLE[6])}</Avatar.Fallback>
					</Avatar.Root>
					<p class="text-sm text-muted-foreground">The initials stay in its place.</p>
				</div>
			</div>
			<div class="grid content-start gap-3 @xl:col-span-2">
				{@render label('In a list')}
				<ul class="grid gap-1 @xl:grid-cols-2">
					<li class="flex min-w-0 items-center gap-3 rounded-md p-2">
						{@render brand('size-9')}
						<span class="min-w-0">
							<span class="block truncate text-sm font-medium">{name}</span>
							<span class="block truncate text-sm text-muted-foreground">hello@{handle}.com</span>
						</span>
						<Badge variant="secondary" class="ms-auto">Owner</Badge>
					</li>
					{#each PEOPLE.slice(0, 3) as who (who)}
						<li class="flex min-w-0 items-center gap-3 rounded-md p-2">
							{@render person(who, 'size-9')}
							<span class="min-w-0">
								<span class="block truncate text-sm font-medium">{who}</span>
								<span class="block truncate text-sm text-muted-foreground">{who.split(' ')[0].toLowerCase()}@example.com</span>
							</span>
						</li>
					{/each}
				</ul>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Progress -->
	<div class="grid min-w-0 grid-cols-1 gap-6">
		{@render heading('Progress', 'How far a task has come, when it takes long enough to wait for. It fills at the brand\'s speed; without movement where less is asked for.')}
		<div class="grid grid-cols-1 gap-6 @xl:grid-cols-2">
			<div class="grid content-start gap-4">
				{@render label('Values')}
				{#each [0, 25, 60, 100] as value (value)}
					<div class="grid gap-1.5">
						<div class="flex justify-between text-sm">
							<span id="{uid}-progress-{value}">{value === 100 ? 'Done' : value ? 'In progress' : 'Not started'}</span>
							<span class="text-muted-foreground tabular-nums">{value} %</span>
						</div>
						<Progress {value} aria-labelledby="{uid}-progress-{value}" />
					</div>
				{/each}
			</div>
			<div class="grid content-start gap-6">
				<div class="grid gap-3">
					{@render label('Live')}
					<div class="grid gap-1.5">
						<div class="flex justify-between gap-3 text-sm">
							<span id="{uid}-upload">The price list</span>
							<span class="text-muted-foreground tabular-nums" aria-live="polite">
								{uploaded === null ? 'Not sent' : uploaded >= 100 ? 'Sent' : `${uploaded} %`}
							</span>
						</div>
						<Progress value={uploaded ?? 0} aria-labelledby="{uid}-upload" />
					</div>
					<div>
						<Button size="sm" variant="outline" onclick={upload} disabled={uploaded !== null && uploaded < 100}>
							<Upload aria-hidden="true" />{uploaded === null ? 'Send it' : 'Send it again'}
						</Button>
					</div>
				</div>
				<div class="grid gap-3">
					{@render label('No idea how long')}
					<div class="grid gap-1.5">
						<span id="{uid}-busy" class="text-sm">Reading the website of {name}</span>
						<Progress value={null} aria-labelledby="{uid}-busy" aria-valuetext="Working" />
					</div>
				</div>
				<div class="grid gap-3">
					{@render label('Thicker, in a card')}
					<div class="grid gap-2 rounded-lg border-(length:--border-width) bg-card p-4 text-card-foreground shadow-sm">
						<div class="flex items-baseline justify-between gap-3">
							<span id="{uid}-goal" class="heading">This month's goal</span>
							<span class="text-sm text-muted-foreground tabular-nums">369 of 450</span>
						</div>
						<Progress value={369} max={450} class="h-3" aria-labelledby="{uid}-goal" aria-valuetext="369 of 450 orders" />
					</div>
				</div>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Skeleton -->
	<div class="grid min-w-0 grid-cols-1 gap-6">
		{@render heading('Skeleton', 'The shape of what is about to appear, so the page does not jump when it does. Use it for waits under a few seconds.')}
		<div class="grid grid-cols-1 gap-4 @xl:grid-cols-2">
			<div class="grid content-start gap-3">
				{@render label('While loading')}
				<div class="grid gap-4 rounded-xl border-(length:--border-width) bg-card p-5 text-card-foreground shadow-sm" aria-hidden="true">
					<div class="flex items-center gap-3">
						<Skeleton class="size-10 rounded-full" />
						<div class="grid flex-1 gap-2">
							<Skeleton class="h-4 w-2/5" />
							<Skeleton class="h-3 w-1/4" />
						</div>
					</div>
					<Skeleton class="h-28 w-full rounded-lg" />
					<div class="grid gap-2">
						<Skeleton class="h-3 w-full" />
						<Skeleton class="h-3 w-11/12" />
						<Skeleton class="h-3 w-3/5" />
					</div>
				</div>
			</div>
			<div class="grid content-start gap-3">
				<div class="flex items-center justify-between gap-3">
					{@render label('Loaded')}
					<Button size="sm" variant="ghost" class="-my-1.5" onclick={reload} disabled={reloading}><RotateCcw aria-hidden="true" />Load again</Button>
				</div>
				<div
					class="grid gap-4 rounded-xl border-(length:--border-width) bg-card p-5 text-card-foreground shadow-sm"
					aria-busy={reloading}
					aria-live="polite"
				>
					{#if reloading}
						<span class="sr-only">Loading</span>
						<div class="flex items-center gap-3">
							<Skeleton class="size-10 rounded-full" />
							<div class="grid flex-1 gap-2">
								<Skeleton class="h-4 w-2/5" />
								<Skeleton class="h-3 w-1/4" />
							</div>
						</div>
						<Skeleton class="h-28 w-full rounded-lg" />
						<div class="grid gap-2">
							<Skeleton class="h-3 w-full" />
							<Skeleton class="h-3 w-11/12" />
							<Skeleton class="h-3 w-3/5" />
						</div>
					{:else}
						<div class="flex items-center gap-3">
							{@render brand('size-10')}
							<div class="min-w-0">
								<p class="truncate font-medium">{name}</p>
								<p class="text-xs text-muted-foreground">Today</p>
							</div>
						</div>
						<div class="grid h-28 place-items-center rounded-lg bg-muted px-4 text-center">
							<p class="heading line-clamp-3 text-lg leading-snug">{copy.headline}</p>
						</div>
						<p class="line-clamp-3 text-sm text-muted-foreground">{copy.body}</p>
					{/if}
				</div>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Alert -->
	<div class="grid min-w-0 grid-cols-1 gap-6">
		{@render heading('Alert', 'A message in the page that stays until the matter is settled: a state, a warning, something that went wrong. The words say how serious it is, not only the colour.')}
		<div class="grid grid-cols-1 gap-4 @2xl:grid-cols-2">
			<div class="grid content-start gap-3">
				{@render label('Default')}
				<Alert.Root role="status">
					<Info aria-hidden="true" />
					<Alert.Title>A new look for {name}</Alert.Title>
					<Alert.Description>{copy.headline}</Alert.Description>
				</Alert.Root>
			</div>
			<div class="grid content-start gap-3">
				{@render label('Destructive')}
				<Alert.Root variant="destructive">
					<CircleAlert aria-hidden="true" />
					<Alert.Title>Error: the payment did not go through</Alert.Title>
					<Alert.Description>
						<p>Order 1044 is kept for a day. Check the card's details and try again.</p>
					</Alert.Description>
				</Alert.Root>
			</div>
			<div class="grid content-start gap-3">
				{@render label('With an action')}
				<Alert.Root role="status">
					<CircleCheck aria-hidden="true" />
					<Alert.Title>Saved</Alert.Title>
					<Alert.Description>
						<p>Everyone with the link sees the new version.</p>
						<Button size="sm" variant="outline" class="mt-2">{copy.button}</Button>
					</Alert.Description>
				</Alert.Root>
			</div>
			<div class="grid content-start gap-3">
				{@render label('Title only, no icon')}
				<Alert.Root role="status">
					<Alert.Title>Prices change on the first of the month.</Alert.Title>
				</Alert.Root>
			</div>
			<div class="grid content-start gap-3 @2xl:col-span-2">
				{@render label('Appearing, and announced')}
				<div class="flex flex-wrap items-center gap-3">
					<Button size="sm" variant="outline" onclick={() => (offline = !offline)} aria-pressed={offline}>
						<WifiOff aria-hidden="true" />{offline ? 'Back online' : 'Go offline'}
					</Button>
					<span class="text-sm text-muted-foreground">A screen reader says it at once when it appears.</span>
				</div>
				<!-- The live region is there from the start; what appears inside it is what is announced. -->
				<div role="alert" class="grid">
					{#if offline}
						<Alert.Root variant="destructive" role="presentation">
							<WifiOff aria-hidden="true" />
							<Alert.Title>Warning: no connection</Alert.Title>
							<Alert.Description>Changes are kept on this device and sent when the connection is back.</Alert.Description>
						</Alert.Root>
					{/if}
				</div>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Scroll area -->
	<div class="grid min-w-0 grid-cols-1 gap-6">
		{@render heading('Scroll area', 'A box that scrolls on its own, with quiet bars in the brand\'s colours. Tab to it, then the arrow keys scroll it.')}
		<div class="grid grid-cols-1 gap-6 @2xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
			<div class="grid min-w-0 content-start gap-3">
				{@render label('Up and down')}
				<ScrollArea label="Recent activity" type="always" class="h-64 rounded-lg border-(length:--border-width) bg-card text-card-foreground">
					<div class="p-4">
						<p class="heading mb-3 text-sm">Recent activity</p>
						<ul class="grid">
							{#each ACTIVITY as entry, i (i)}
								<li class="flex items-start gap-3 py-2.5 text-sm">
									{@render person(entry.who, 'size-7')}
									<span class="min-w-0 flex-1"><span class="font-medium">{entry.who}</span> {entry.what}</span>
									<span class="shrink-0 text-xs text-muted-foreground">{entry.at}</span>
								</li>
								{#if i < ACTIVITY.length - 1}<Separator />{/if}
							{/each}
						</ul>
					</div>
				</ScrollArea>
			</div>
			<div class="grid min-w-0 content-start gap-3">
				{@render label('Sideways')}
				<ScrollArea label="Orders per week" orientation="horizontal" type="always" class="rounded-lg border-(length:--border-width) bg-card text-card-foreground">
					<ul class="flex w-max gap-3 p-4">
						{#each WEEKS as week, i (i)}
							<li class="grid w-32 shrink-0 gap-1 rounded-md border-(length:--border-width) bg-background p-3">
								<span class="eyebrow text-muted-foreground">Week {String(week.week).slice(1)}</span>
								<span class="heading text-2xl tabular-nums">{week.now}</span>
								<span class="text-xs text-muted-foreground">visitors</span>
							</li>
						{/each}
					</ul>
				</ScrollArea>
			</div>
		</div>
	</div>

	<Separator />

	<!-- Charts -->
	<div class="grid min-w-0 grid-cols-1 gap-6">
		{@render heading(
			'Charts',
			'Bar, line and donut, drawn by hand in the five chart colours. Each series also has its own pattern or marker and its name, so nobody needs to tell the colours apart. Point at a chart, or Tab to it and use the arrow keys, to read the values.'
		)}

		{#snippet numbers(id: string, checked: boolean, set: (value: boolean) => void)}
			<div class="flex items-center gap-2">
				<Switch id="{uid}-{id}" {checked} onCheckedChange={set} />
				<Label for="{uid}-{id}" class="text-sm font-normal">Show the numbers</Label>
			</div>
		{/snippet}

		<div class="grid grid-cols-1 gap-4 @3xl:grid-cols-2">
			<Card.Root class="min-w-0 gap-4">
				<Card.Header>
					<Card.Title class="heading">Orders per month</Card.Title>
					<Card.Description>By how they were placed. Sample numbers.</Card.Description>
				</Card.Header>
				<Card.Content class="grid gap-4">
					<Chart.BarChart data={MONTHS} x="month" xLabel="Month" series={CHANNELS} label="Orders per month, by how they were placed (sample numbers)" table={numbersBar} />
					{@render numbers('bar', numbersBar, (value) => (numbersBar = value))}
				</Card.Content>
			</Card.Root>

			<Card.Root class="min-w-0 gap-4">
				<Card.Header>
					<Card.Title class="heading">Visitors per week</Card.Title>
					<Card.Description>This year against the last. Sample numbers.</Card.Description>
				</Card.Header>
				<Card.Content class="grid gap-4">
					<Chart.LineChart data={WEEKS} x="week" xLabel="Week" series={YEARS} label="Visitors per week, this year and last year (sample numbers)" table={numbersLine} />
					{@render numbers('line', numbersLine, (value) => (numbersLine = value))}
				</Card.Content>
			</Card.Root>

			<Card.Root class="min-w-0 gap-4 @3xl:col-span-2">
				<Card.Header>
					<Card.Title class="heading">How new customers heard of {name}</Card.Title>
					<Card.Description>Asked at the first order. Sample numbers.</Card.Description>
				</Card.Header>
				<Card.Content class="grid gap-4">
					<Chart.DonutChart
						data={HEARD}
						total="New customers"
						nameLabel="Heard of it through"
						valueLabel="Customers"
						label="How new customers heard of {name} (sample numbers)"
						table={numbersDonut}
					/>
					{@render numbers('donut', numbersDonut, (value) => (numbersDonut = value))}
				</Card.Content>
			</Card.Root>
		</div>

		<div class="grid min-w-0 gap-3">
			{@render label('A single series, and nothing yet')}
			<div class="grid grid-cols-1 gap-4 @2xl:grid-cols-2">
				<div class="min-w-0 rounded-lg border-(length:--border-width) bg-card p-4 text-card-foreground">
					<Chart.LineChart data={WEEKS} x="week" xLabel="Week" series={YEARS.slice(0, 1)} area height={160} label="Visitors per week, this year (sample numbers)" />
				</div>
				<div class="min-w-0 rounded-lg border-(length:--border-width) bg-card p-4 text-card-foreground">
					<Chart.BarChart data={[]} x="month" series={CHANNELS.slice(0, 1)} height={160} label="Orders per month: none yet" />
				</div>
			</div>
		</div>
	</div>
</div>
