import type { Component } from 'svelte';
import type { Draft } from '#lib/brand.ts';
import type { Copy } from '#lib/components/brand/kit.ts';

/** The sections of the kitchen sink: every `.svelte` file in this folder (see README.md). */

/** The brand's chosen logo as addresses for an `<img>`: as it is, and the version for dark grounds where there is one. */
export type SinkLogo = { light: string; dark?: string };

/**
 * What a section gets. `name` and `copy` always; `draft` and `logo` where the page has them (the
 * kit's Components page passes both). A section that only takes `name` and `copy` still works.
 */
export type SinkProps = { name: string; copy: Copy; draft?: Draft | null; logo?: SinkLogo | null };

export type SinkSection = {
	id: string;
	title: string;
	order: number;
	component: Component<SinkProps>;
};

const modules = import.meta.glob<{
	default: Component<SinkProps>;
	section?: { id: string; title: string; order: number };
}>('./*.svelte', { eager: true });

export const SINK_SECTIONS: SinkSection[] = Object.values(modules)
	.flatMap((module) => (module.section ? [{ ...module.section, component: module.default }] : []))
	.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
