<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { cn } from '#lib/utils.ts';
	import type { Copy } from './kit.ts';

	/**
	 * A small piece of product UI in whatever look is in scope: card, text, field, buttons, badge.
	 * Every word is the brand's own (its voice samples, else its strategy), so a German brand's
	 * specimen is not set in English; the only fixed words are the field's label and its example.
	 */
	let { name, copy, class: className }: { name: string; copy: Copy; class?: string } = $props();
	const uid = $props.id();
	const short = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…`);
</script>

<Card.Root class={cn('gap-4 py-5', className)}>
	<Card.Header class="px-5">
		<Card.Title class="heading text-lg/6">{short(copy.headline, 60)}</Card.Title>
		<Card.Description>{short(copy.body, 120)}</Card.Description>
		<Card.Action><Badge variant="secondary">{short(name, 18)}</Badge></Card.Action>
	</Card.Header>
	<Card.Content class="grid gap-2 px-5">
		<Label for="{uid}-email">E-mail</Label>
		<Input id="{uid}-email" type="email" placeholder="name@example.com" />
	</Card.Content>
	<Card.Footer class="flex-wrap gap-2 px-5">
		<Button>{copy.button}</Button>
		<Button variant="outline" size="icon" aria-label={name}>→</Button>
	</Card.Footer>
</Card.Root>
