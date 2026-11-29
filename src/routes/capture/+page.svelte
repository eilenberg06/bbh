<script lang="ts">
	import { at } from '#lib/at.ts';
	import Mark from '#lib/components/capture/Mark.svelte';
	import StartForm from '#lib/components/capture/StartForm.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const host = (u: string) => {
		try {
			return new URL(u).host.replace(/^www\./, '');
		} catch {
			return u;
		}
	};
</script>

<main class="flex min-h-screen flex-col">
	<header class="flex h-12 items-center justify-between px-5">
		<Mark />
		<span class="label">Brand capture</span>
	</header>
	<section class="flex flex-1 items-center justify-center px-5 pb-24">
		<div class="w-full max-w-[440px]">
			<h1 class="text-[28px] leading-[34px] font-medium tracking-[-0.02em] text-ink">Capture a brand from its website.</h1>
			<p class="mt-2 text-[14px] leading-[21px] text-ink-2">
				An agent reads the live site and its guidelines, measures colour, type, shape and motion, and lays the brand system out on one screen.
			</p>
			<StartForm />
			{#if data.runs.length}
				<div class="mt-14">
					<div class="label mb-2">Recent</div>
					<ul class="divide-y divide-line border-y border-line">
						{#each data.runs as r (r.id)}
							<li>
								<a href={at(`/capture/${r.id}`)} class="group flex items-center justify-between py-2.5 text-[13px] text-ink-2 hover:text-ink">
									<span class="truncate">
										<span class="text-ink">{r.name || host(r.url)}</span>
										<span class="text-muted"> · {host(r.url)}</span>
										{#if r.guidelineUrl}<span class="text-muted"> + guidelines</span>{/if}
									</span>
									<span class="num text-faint group-hover:text-muted">{new Date(r.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
								</a>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
		</div>
	</section>
</main>
