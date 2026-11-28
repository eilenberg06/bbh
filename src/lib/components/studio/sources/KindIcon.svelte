<script lang="ts">
	import AtSign from '@lucide/svelte/icons/at-sign';
	import FileText from '@lucide/svelte/icons/file-text';
	import Globe from '@lucide/svelte/icons/globe';
	import Image from '@lucide/svelte/icons/image';
	import MessageSquareText from '@lucide/svelte/icons/message-square-text';
	import Shapes from '@lucide/svelte/icons/shapes';
	import Type from '@lucide/svelte/icons/type';
	import Video from '@lucide/svelte/icons/video';
	import type { SourceKind } from '#lib/intake.ts';
	import { cn } from '#lib/utils.ts';

	/** The small picture that says what kind of source a row is. */
	let { kind, class: className }: { kind: SourceKind; class?: string } = $props();

	const ICONS = {
		website: Globe,
		pdf: FileText,
		social: AtSign,
		text: MessageSquareText,
		image: Image,
		video: Video,
		logo: Shapes,
		font: Type
	} as const;
	const Icon = $derived(ICONS[kind]);
</script>

<Icon class={cn('size-4', className)} aria-hidden="true" />
