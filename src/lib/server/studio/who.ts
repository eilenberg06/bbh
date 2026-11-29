import { maybeBrand } from '../brands/context.ts';
import { callTool, type CallResult } from '../call.ts';
import type { Who as Caller } from '../tool.ts';

/**
 * Who makes a tool call from the studio, for the tools that only a person may use (signing off,
 * accepting a finding: `personOnly` in `audit/apply.ts`, which reads it from the tool's context).
 * `person`: a click in the studio (the act endpoint, a confirmation card), with the signed-in
 * account. `assistant`: the studio's own agent.
 */
export type Who = Caller & { by: 'person' | 'assistant' };

/** A click by whoever is signed in to this request. */
export const person = (): Who => {
	const email = maybeBrand()?.user?.email;
	return email ? { by: 'person', account: email } : { by: 'person' };
};

export const ASSISTANT: Who = { by: 'assistant' };

/**
 * `callTool` with who is calling: `call.ts` refuses the person's acts for the assistant and hands
 * the caller to the tool's context. The studio's own guards (`confirm.ts`) come before it.
 */
export const callAs = (name: string, input: Record<string, unknown>, origin: string, who: Who): Promise<CallResult> => callTool(name, input, origin, who);
