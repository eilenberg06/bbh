<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { Separator } from '#lib/components/ui/separator/index.ts';
	import type { Copy } from './kit.ts';
	import MiniUI from './MiniUI.svelte';

	/** shadcn/ui components in the brand's look: what the exported theme does to a real project. */
	let { name, copy }: { name: string; copy: Copy } = $props();
	const uid = $props.id();
</script>

<div class="grid gap-8 @4xl:grid-cols-[7fr_5fr] @4xl:gap-12">
	<div class="grid content-start gap-6">
		<div>
			<p class="eyebrow text-muted-foreground">Buttons</p>
			<div class="mt-3 flex flex-wrap items-center gap-2.5">
				<Button>{copy.button}</Button>
				<Button variant="secondary">Secondary</Button>
				<Button variant="outline">Outline</Button>
				<Button variant="ghost">Ghost</Button>
				<Button variant="destructive">Delete</Button>
				<Button variant="link">Link</Button>
			</div>
			<div class="mt-3 flex flex-wrap items-center gap-2.5">
				<Button size="sm">Small</Button>
				<Button>Default</Button>
				<Button size="lg">Large</Button>
				<Button disabled>Disabled</Button>
			</div>
		</div>
		<Separator />
		<div>
			<p class="eyebrow text-muted-foreground">Badges</p>
			<div class="mt-3 flex flex-wrap items-center gap-2">
				<Badge>Default</Badge>
				<Badge variant="secondary">Secondary</Badge>
				<Badge variant="outline">Outline</Badge>
				<Badge variant="destructive">Destructive</Badge>
			</div>
		</div>
		<Separator />
		<div>
			<p class="eyebrow text-muted-foreground">Fields</p>
			<div class="mt-3 grid gap-4 @md:grid-cols-2">
				<div class="grid content-start gap-2">
					<Label for="{uid}-name">Name</Label>
					<Input id="{uid}-name" placeholder="Your name" />
					<p class="text-sm text-muted-foreground">As it should appear on the doorbell.</p>
				</div>
				<div class="grid content-start gap-2">
					<Label for="{uid}-code">Postcode</Label>
					<Input id="{uid}-code" value="1204" aria-invalid="true" />
					<p class="text-sm text-destructive">A postcode has five digits.</p>
				</div>
			</div>
		</div>
	</div>

	<div class="grid content-start gap-3">
		<p class="eyebrow text-muted-foreground">Card</p>
		<MiniUI {name} {copy} />
	</div>
</div>
