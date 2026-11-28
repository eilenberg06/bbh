<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { cn } from '#lib/utils.ts';
	import type { Copy } from './kit.ts';

	/** A small piece of product UI in whatever look is in scope: card, text, field, buttons, badge. */
	let { name, copy, class: className }: { name: string; copy: Copy; class?: string } = $props();
	const uid = $props.id();
</script>

<Card.Root class={cn('gap-4 py-5', className)}>
	<Card.Header class="px-5">
		<Card.Title class="heading text-lg/6">Welcome to {name}</Card.Title>
		<Card.Description>Leave your address and we will keep you posted.</Card.Description>
		<Card.Action><Badge variant="secondary">New</Badge></Card.Action>
	</Card.Header>
	<Card.Content class="grid gap-2 px-5">
		<Label for="{uid}-email">Email</Label>
		<Input id="{uid}-email" type="email" placeholder="you@example.com" />
	</Card.Content>
	<Card.Footer class="flex-wrap gap-2 px-5">
		<Button>{copy.button}</Button>
		<Button variant="outline">Not now</Button>
	</Card.Footer>
</Card.Root>
