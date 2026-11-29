import type { Finding } from './audit.ts';
import { STEPS, type Draft, type Step } from './brand.ts';
import type { FontNote } from './fonts-status.ts';
import type { GateState } from './gates.ts';
import type { Source } from './intake.ts';
import type { Look } from './theme.ts';

/**
 * The studio: our own guided way through the brand work, for someone who is not using Claude with
 * our MCP server. This file is the contract between its server side (`/studio/api/...`) and its
 * pages: the state they show, and the messages of the conversation.
 */

/** A logo on the board, as the pages show it. `url` is the SVG's address; show it through `<img>` only. */
export type BoardLogo = {
	n: number;
	name: string;
	subject: string;
	stylised: boolean;
	/** False while the drawing is being made, and for good if it failed (then `failed` says why). */
	drawn: boolean;
	/** Why the drawing failed. Absent while it is still being drawn. */
	failed?: string;
	url: string | null;
	/** What the reviewer said about each drawing. */
	attempts: { subject: string; drawn: boolean; clean: boolean; problems: string }[];
	animationIdeas: { label: string; motion: string; pitch: string }[];
	animations: { label: string; motion: string; built: boolean; approved: boolean; url: string | null }[];
} & LogoGrounds;

/**
 * How a drawn logo goes on the brand colour, measured on the server by `onGrounds` in
 * `server/logo.ts`, so the Logo panel shows the version that is used there.
 */
export type LogoGrounds = {
	/** `one colour`: on the brand colour the mark stands in one colour, as the logo pack's avatar does. */
	onPrimary?: 'as is' | 'one colour';
	/** Whether that one colour (the brand's `primary-foreground`) is light or dark. */
	onPrimaryInk?: 'light' | 'dark';
};

export type BoardView = {
	ideas: { subject: string; pitch: string; stylised: boolean }[];
	logos: BoardLogo[];
};

/** Everything the studio shows, in one piece. Fetched whole after every change. */
export type StudioState = {
	/** `null` until a brand is started. */
	draft: Draft | null;
	sources: Source[];
	findings: Finding[];
	/** Empty until a brand is started. */
	gates: GateState[];
	/** 0 to 100. */
	completeness: number;
	/** What comes next in the usual order. `start` without a brand. */
	next: 'start' | 'strategy' | Step | 'logo' | 'done';
	/** The "Next: ..." line the tools end with: what to do now, in words. */
	guide: string;
	board: BoardView;
	/** The chosen logo's address for an `<img>`, without the brand's prefix (show it through `at()`), or `null`. */
	logo: string | null;
	/**
	 * What the frame's bar shows of the chosen logo on its light and its dark page, measured there
	 * (`server/studio/frame-logo.ts`); absent without a chosen logo.
	 */
	frameLogo?: FrameLogo;
	/** True if this server has a model (a Gemini or an Anthropic key), so the studio's own agent can talk and write. Without it the studio works by clicking only. */
	agent: boolean;
	/** The brand's name for the frame: the draft's own once it has one, else the name typed at `/new`. Empty when neither is there. */
	name?: string;
	/**
	 * One of the brand's own pictures that can carry a panel's header: read from its material, never
	 * generated, large and detailed enough (`brandPicture` in `server/studio/preview-look.ts`). An
	 * address for an `<img>`, without the brand's prefix (show it through `at()`), or `null`.
	 */
	picture?: string | null;
	/**
	 * What the brand's own material shows of its look before it is adopted (`server/studio/preview-look.ts`):
	 * the studio wears it where nothing is decided yet (`lookSoFar` in `look-so-far.ts`). Present only
	 * while a visual step (fonts, colours, roundness, surface, motion) is undecided and a source has
	 * been read. `look` holds only the parts the material speaks about; `mode` is the mode the brand
	 * itself appears in; `logo` and `picture` are addresses for an `<img>`, without the brand's prefix
	 * (show them through `at()`), or `null`. Decides nothing, and is for the brand's people only.
	 */
	preview?: { look: Partial<Look>; mode: 'light' | 'dark'; logo: string | null; picture: string | null };
	/**
	 * What the material says about each typeface it shows: whether a font file of it is kept, and if
	 * not, what is known about why (`server/studio/font-notes.ts`). The font status reads it
	 * (`fontStatus` in `fonts-status.ts`). Absent until a source has been read.
	 */
	fonts?: FontNote[];
};

/**
 * Per mode, the file of the chosen logo that reads on the frame's page there: an address without
 * the brand's prefix, and `tile`, the colour of a small ground to set it on when it reads only on
 * the other mode's page; `null` where no version reads (the frame sets the initial and the name).
 */
export type FrameLogo = Record<'light' | 'dark', { address: string; tile?: string } | null>;

/** The places of the studio. `collect`: sources. `review`: the audit. Then the decisions in order, and the end. */
export const VIEWS = ['collect', 'review', 'strategy', ...STEPS, 'logo', 'finish'] as const;
export type View = (typeof VIEWS)[number];

export const VIEW_NAMES: Record<View, string> = {
	collect: 'Collect',
	review: 'Review',
	strategy: 'Strategy',
	values: 'Values',
	fonts: 'Typography',
	colors: 'Colour',
	roundness: 'Roundness',
	surface: 'Surface',
	motion: 'Motion',
	voice: 'Voice',
	imagery: 'Imagery',
	logo: 'Logo',
	finish: 'Finish'
};

/** The view to open for the state: where the work is. */
export function viewFor(state: StudioState): View {
	if (!state.draft) return 'collect';
	if (state.next === 'done') return 'finish';
	if (state.next === 'start') return 'collect';
	return state.next;
}

/** What a tool call from the studio comes back with (`POST /studio/api/act`). */
export type ActResult = {
	text: string;
	isError: boolean;
	files: { name: string; url: string }[];
	state: StudioState;
};

/** One tool call the agent made during a reply. */
export type ChatTool = { name: string; input: Record<string, unknown>; text?: string; isError?: boolean };

export type ChatMessage = {
	role: 'user' | 'assistant';
	text: string;
	/** The tools the agent called while writing this reply, in order. */
	tools?: ChatTool[];
	at: string;
};

/**
 * A tool call the studio's assistant may not make on its own (`server/studio/confirm.ts`): shown in
 * the chat with "Do it" and "No"; only the person's click runs it.
 */
export type Confirmation = {
	/** Unique in the conversation. */
	id: string;
	tool: string;
	input: Record<string, unknown>;
	/** What will happen, in one plain sentence. */
	sentence: string;
	/** `superseded`: a newer card for the same act replaced it before it was answered; it is no longer open. */
	state: 'waiting' | 'done' | 'failed' | 'declined' | 'superseded';
	/** What the tool said once the person clicked "Do it". */
	outcome?: string;
};

/** A message as the page shows it and the server stores it. */
export type ShownMessage = ChatMessage & {
	/** Why the reply broke off, if it did after some of it was written. */
	failed?: string;
	/** Tool calls of this reply that wait for (or got) the person's answer. */
	confirm?: Confirmation[];
};

/** `GET /studio/api/chat`. `answering`: a reply is being written right now (a reloaded page follows it). */
export type ChatHistory = { messages: ShownMessage[]; available: boolean; answering: boolean };

/** `POST /studio/api/chat/confirm` with `{ id, yes }` answers this. */
export type ConfirmResult = {
	confirm: Confirmation;
	isError: boolean;
	text: string;
	state: StudioState;
	/** Cards of the same reply still waiting: the assistant goes on by itself only once this is 0. */
	waiting: number;
};

/**
 * `POST /studio/api/chat` with `{ text }` answers as a stream of server-sent events, each a JSON
 * `ChatEvent` in its `data:` line. The stream ends after `done` or `error`.
 */
export type ChatEvent =
	| { type: 'text'; delta: string }
	| { type: 'tool'; name: string; input: Record<string, unknown> }
	| { type: 'tool_result'; name: string; text: string; isError: boolean }
	| { type: 'confirm'; confirm: Confirmation; supersedes?: string[] }
	| { type: 'done' }
	| { type: 'error'; message: string };
