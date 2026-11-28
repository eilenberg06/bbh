<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Checkbox } from '#lib/components/ui/checkbox/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { cn } from '#lib/utils.ts';
	import BrandSign from './BrandSign.svelte';
	import { NOWHERE, nowhere, tag, type BlockContent, type Level } from './content.ts';

	/**
	 * A sign-in form on a card, with the logo and a line in the brand's voice. The same block as
	 * `brand-sign-in` in the React export. It is a real form (labels, autocomplete, the browser's
	 * own checks, errors said in words), but on the kit it sends nothing: a valid form says so.
	 */
	let { content, level = 2, class: className }: { content: BlockContent; level?: Level; class?: string } = $props();
	const uid = $props.id();

	let email = $state('');
	let password = $state('');
	let remember = $state(true);
	let tried = $state(false);
	let done = $state(false);

	const emailError = $derived(tried && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'Enter the address you signed up with.' : '');
	const passwordError = $derived(tried && !password ? 'Enter your password.' : '');

	function submit(event: SubmitEvent) {
		event.preventDefault();
		tried = true;
		done = !emailError && !passwordError;
	}
</script>

<Card.Root class={cn('w-full min-w-0', className)}>
	<Card.Header class="gap-3">
		<BrandSign name={content.name} logo={content.logo} />
		<svelte:element this={tag(level)} class="heading mt-2 text-2xl/tight">Sign in to {content.name}</svelte:element>
		{#if content.headline}<Card.Description class="text-pretty">{content.headline}</Card.Description>{/if}
	</Card.Header>
	<!-- `novalidate`: the form says what is wrong in its own words, under the field, instead of the browser's bubble. -->
	<form class="grid gap-6" novalidate onsubmit={submit} oninput={() => (done = false)}>
		<Card.Content class="grid gap-4">
			<div class="grid gap-2">
				<Label for="{uid}-email">Email</Label>
				<Input
					id="{uid}-email"
					name="email"
					type="email"
					autocomplete="email"
					required
					bind:value={email}
					aria-invalid={emailError ? true : undefined}
					aria-describedby={emailError ? `${uid}-email-error` : undefined}
				/>
				{#if emailError}<p id="{uid}-email-error" class="text-sm text-destructive">{emailError}</p>{/if}
			</div>
			<div class="grid gap-2">
				<div class="flex items-baseline justify-between gap-3">
					<Label for="{uid}-password">Password</Label>
					<a href={NOWHERE} onclick={nowhere} class="rounded-sm text-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">Forgot it?</a>
				</div>
				<Input
					id="{uid}-password"
					name="password"
					type="password"
					autocomplete="current-password"
					required
					bind:value={password}
					aria-invalid={passwordError ? true : undefined}
					aria-describedby={passwordError ? `${uid}-password-error` : undefined}
				/>
				{#if passwordError}<p id="{uid}-password-error" class="text-sm text-destructive">{passwordError}</p>{/if}
			</div>
			<div class="flex items-center gap-2">
				<Checkbox id="{uid}-remember" name="remember" bind:checked={remember} />
				<Label for="{uid}-remember" class="font-normal">Keep me signed in</Label>
			</div>
		</Card.Content>
		<Card.Footer class="grid gap-3">
			<Button type="submit" class="w-full">Sign in</Button>
			<p class="min-h-5 text-center text-sm text-muted-foreground" aria-live="polite">
				{#if done}Signed in as {email}. Not really: nothing is sent from the kit.{:else}
					New to {content.name}? <a href={NOWHERE} onclick={nowhere} class="rounded-sm font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">Create an account</a>
				{/if}
			</p>
		</Card.Footer>
	</form>
</Card.Root>
