import { maybeBrand } from '../brands/context.ts';
import { callTool, type CallResult } from '../call.ts';

/**
 * Who makes a tool call from the studio, for the tools that only a person may use (signing off,
 * accepting a finding: `personOnly` in `audit/apply.ts`, which reads it from the tool's context).
 * `person`: a click in the studio (the act endpoint, a confirmation card), with the signed-in
 * account. `assistant`: the studio's own agent.
 */
export type Who = { by: 'person' | 'assistant'; account?: string };

/** A click by whoever is signed in to this request. */
export const person = (): Who => {
	const email = maybeBrand()?.user?.email;
	return email ? { by: 'person', account: email } : { by: 'person' };
};

export const ASSISTANT: Who = { by: 'assistant' };

/**
 * `callTool` with who is calling. `call.ts` takes this as its fourth argument once the MCP owner's
 * change is merged (and hands it to the tool's context); until then the extra argument is ignored
 * and the studio's own guards (`confirm.ts`) are what holds.
 */
export const callAs = (name: string, input: Record<string, unknown>, origin: string, who: Who): Promise<CallResult> =>
	(callTool as (name: string, input: Record<string, unknown>, origin: string, who: Who) => Promise<CallResult>)(name, input, origin, who);
