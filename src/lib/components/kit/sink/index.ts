import type { Component } from 'svelte';
import type { Copy } from '#lib/components/brand/kit.ts';

/** The sections of the kitchen sink: every `.svelte` file in this folder (see README.md). */

export type SinkSection = {
	id: string;
	title: string;
	order: number;
	component: Component<{ name: string; copy: Copy }>;
};

const modules = import.meta.glob<{
	default: Component<{ name: string; copy: Copy }>;
	section?: { id: string; title: string; order: number };
}>('./*.svelte', { eager: true });

export const SINK_SECTIONS: SinkSection[] = Object.values(modules)
	.flatMap((module) => (module.section ? [{ ...module.section, component: module.default }] : []))
	.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
