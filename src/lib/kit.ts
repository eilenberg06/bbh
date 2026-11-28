/**
 * The brand kit: the finished brand as a small website of its own under `/kit`, in the brand's
 * look. This list is its table of contents; the navigation and the overview page are built from it.
 */

export type KitPage = {
	id: string;
	/** The address, under `/kit`. */
	path: string;
	title: string;
	/** The heading it stands under in the navigation. Empty for the overview. */
	group: '' | 'Brand' | 'Build';
	/** What is on it, in a sentence, for the overview's cards. */
	what: string;
};

export const KIT_PAGES: KitPage[] = [
	{ id: 'overview', path: '/kit', title: 'Overview', group: '', what: 'One home for the brand.' },
	{ id: 'story', path: '/kit/story', title: 'Story', group: 'Brand', what: 'Why the brand exists, who it is for, and the values everything follows from.' },
	{ id: 'logos', path: '/kit/logos', title: 'Logos', group: 'Brand', what: 'The logo in every version, with clear space, minimum sizes and downloads.' },
	{ id: 'colors', path: '/kit/colors', title: 'Colours', group: 'Brand', what: 'Every colour with its values and its role, in light and dark, with contrast.' },
	{ id: 'typography', path: '/kit/typography', title: 'Typography', group: 'Brand', what: 'The typefaces, the scale, and how they are set.' },
	{ id: 'voice', path: '/kit/voice', title: 'Voice', group: 'Brand', what: 'How the brand speaks, with examples to write by.' },
	{ id: 'imagery', path: '/kit/imagery', title: 'Imagery', group: 'Brand', what: 'What the brand’s pictures look like, and the pictures and films it has.' },
	{ id: 'motion', path: '/kit/motion', title: 'Motion', group: 'Brand', what: 'How things move: speed, curve, and the logo in motion.' },
	{ id: 'components', path: '/kit/components', title: 'Components', group: 'Build', what: 'Every interface component in the brand’s look: the kitchen sink.' },
	{ id: 'applications', path: '/kit/applications', title: 'Applications', group: 'Build', what: 'The brand at work: a landing page, a post, a slide, a card.' },
	{ id: 'downloads', path: '/kit/downloads', title: 'Downloads', group: 'Build', what: 'The brand as files: brand.json, tokens, themes, components, logo pack.' },
	{ id: 'ai', path: '/kit/ai', title: 'Build with AI', group: 'Build', what: 'Connect Claude to the brand, so what it builds is on brand.' }
];

export const KIT_GROUPS = ['Brand', 'Build'] as const;
