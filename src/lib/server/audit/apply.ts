import { KIND_NAMES, SEVERITY_RANK, restatesRequirement, tally, type Alternative, type Area, type Finding, type Severity } from '#lib/audit.ts';
import type { Draft, Signature } from '#lib/brand.ts';
import {
	GATES,
	SIGN_OFF_MISSING,
	missingLine,
	completeness,
	currentGate,
	gateStates,
	isComplete,
	readyToSignOff,
	type GateState
} from '#lib/gates.ts';
import type { Source } from '#lib/intake.ts';
import { loadDraft, requireDraft, updateDraft } from '../draft.ts';
import { listSources } from '../intake/sources.ts';
import { brandUrl } from '../links.ts';
import type { Context, Who } from '../tool.ts';
import { audit } from './index.ts';

/** Who is calling a tool that only a person may use (signing off, accepting a finding): the tool context's `Who`. */
export type Caller = Who;

/** The caller as the tool context gives it. */
export const callerOf = (context?: Partial<Context>): Caller => ({ by: context?.by, account: context?.account, confirmed: context?.confirmed });

/**
 * Refuses a person's act when no person is behind it: the studio's agent never, an MCP client only
 * with the person's confirmation word. A call from inside the server (no `by`) is let through and
 * recorded as not saying who made it.
 */
export function personOnly(caller: Caller, act: string): void {
	if (caller.by === 'assistant')
		throw new Error(
			`Only the person can ${act}. Do not do it for them: tell them what it means and ask them to do it themselves in the studio (the button beside it).`
		);
	if (caller.by === 'mcp' && !caller.confirmed)
		throw new Error(`Only the person can ${act}, and they have not confirmed it for this call. Ask them, and pass on the confirmation they give.`);
}

/** Who did it and how, from the caller. */
export function signature(caller: Caller): Signature {
	const at = new Date().toISOString();
	if (caller.by === 'person')
		return { by: 'person', ...(caller.account ? { account: caller.account } : {}), how: `in the studio${caller.account ? ` by ${caller.account}` : ''}`, at };
	if (caller.by === 'mcp') return { by: 'mcp', how: 'over MCP, confirmed by word', at };
	return { by: 'unknown', how: 'by a tool call that did not say who made it', at };
}

/** Who accepted this finding, if it is accepted. */
export const acceptedBy = (draft: Draft, id: string): Signature | undefined => draft.acceptedBy?.[id];

/**
 * Findings that only restate a requirement of a gate: an open step, a step marked for a second
 * look, empty strategy sections. Accepting one changes nothing (the gate still waits for the
 * decision), so they cannot be accepted, and the gates name the requirement, not the finding.
 */
export const restates = (finding: Pick<Finding, 'id' | 'rule'>) => restatesRequirement(finding);

/** Findings no one can keep as they are: without a logo that opens there is nothing to show. */
const UNACCEPTABLE = new Set(['logo-vector:gone', 'logo-vector:broken']);

/** Why the person cannot accept a finding, or `undefined` if they can. */
export function refusesAccept(finding: Finding): string | undefined {
	if (restates(finding))
		return `"${finding.id}" is not a judgement to keep as it is but a step still to be done: accepting it would not let its gate through. ${finding.fix}`;
	if (UNACCEPTABLE.has(finding.id)) return `"${finding.id}" cannot be kept as it is: the kit and the exports would have no logo to show. ${finding.fix}`;
	return undefined;
}

/**
 * The work behind the audit tools (`tools.ts`): where the brand stands, the review as text, a
 * finding and its alternative looked up by what the caller named, applying an alternative,
 * accepting a finding, and signing off (`publish_brand`). The tools only describe themselves and
 * call these.
 */

/** The brand with everything worked out from it at one moment. */
export type Standing = {
	draft: Draft;
	sources: Source[];
	findings: Finding[];
	states: GateState[];
};

export async function standing(): Promise<Standing> {
	const sources = await listSources();
	const draft = await loadDraft();
	if (!draft) {
		// Material may be there before any brand is: then the way on is adopting it, not starting over.
		if (sources.length)
			throw new Error(
				`No brand has been started yet, but ${plural(sources.length, 'source')} ${sources.length === 1 ? 'is' : 'are'} there. Once they are read (list_sources), adopt_brand turns them into the brand; then review it.`
			);
		return { draft: await requireDraft(), sources, findings: [], states: [] };
	}
	const findings = await audit(draft);
	return { draft, sources, findings, states: gateStates(draft, findings, sources) };
}

/**
 * The gate a finding of this area belongs to: the first gate whose audit looks at the area. What
 * the person brought along belongs to collecting; anything no gate names belongs to the gate that
 * looks at everything. Worked out from `GATES`, so it follows when the gates change.
 */
export function gateOf(area: Area): string {
	const named = GATES.find((gate) => gate.needs.some((need) => need.kind === 'audit' && need.areas?.includes(area)));
	if (named) return named.id;
	if (area === 'sources') {
		const collecting = GATES.find((gate) => gate.needs.some((need) => need.kind === 'material'));
		if (collecting) return collecting.id;
	}
	const everything = GATES.find((gate) => gate.needs.some((need) => need.kind === 'audit' && !need.areas));
	return (everything ?? GATES[GATES.length - 1]).id;
}

/** True when an open finding of this severity keeps its gate (or any) from passing. */
const blocks = (finding: Finding) =>
	!finding.accepted &&
	// A step marked for a second look is a `should`, but its gate waits for it all the same.
	(restates(finding) ||
		GATES.some((gate) =>
			gate.needs.some(
				(need) =>
					need.kind === 'audit' &&
					(!need.areas || need.areas.includes(finding.area)) &&
					SEVERITY_RANK[finding.severity] <= SEVERITY_RANK[need.atLeast]
			)
		));

const list = (items: string[]) => items.join(', ');

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * What a gate still needs, without saying a finding twice: what is not there yet (a step, the
 * strategy, a logo) in the gate's own words, then its open findings by id. A gate that looks at
 * everything (the last) only counts the findings that belong to the gates before it.
 */
export function gateNeeds(state: GateState, findings: Finding[], { before = true }: { before?: boolean } = {}): string[] {
	const line = missingLine;
	const fromFindings = new Set(findings.map(line));
	const besides = state.missing.filter((missing) => !fromFindings.has(missing));
	const unmet = new Set(state.missing);
	const holding = findings.filter((finding) => !finding.accepted && unmet.has(line(finding)));
	// A finding that restates an open step is said by the gate's own line ("not decided: …").
	const here = holding.filter((finding) => gateOf(finding.area) === state.gate.id && !restates(finding));
	const elsewhere = holding.filter((finding) => gateOf(finding.area) !== state.gate.id);
	const judged = elsewhere.filter((finding) => !restates(finding)).length;
	const steps = elsewhere.length - judged;
	const earlier = [
		steps ? `${plural(steps, 'step')} still to decide` : '',
		judged ? `${plural(judged, 'blocking finding')} to resolve or accept` : ''
	].filter(Boolean);
	return [
		...besides,
		...(here.length ? [`resolve or accept ${list(here.map((finding) => finding.id))}`] : []),
		...(earlier.length && before ? [`in the gates before it, ${earlier.join(' and ')}`] : [])
	];
}

/** A gate in a line: its state and what it still needs. */
export function gateLine(state: GateState, states: GateState[], findings: Finding[]): string {
	const { gate } = state;
	if (state.passed) return `${gate.title}: passed.`;
	const needs = gateNeeds(state, findings).join('; ');
	if (!state.reached) {
		const before = states.slice(0, states.indexOf(state)).find((other) => !other.passed);
		return `${gate.title}: not reached yet${before ? ` (${before.gate.title} comes first)` : ''}. ${needs ? `Needs: ${needs}.` : state.status === 'ready' ? 'Its own work is done.' : 'Nothing to do here yet.'}`;
	}
	return `${gate.title}: being worked on. Still needs: ${needs}.`;
}

/** A finding as text, with everything a caller needs to act on it. */
export function findingText(finding: Finding): string {
	const lines = [
		`- [${finding.severity}, ${KIND_NAMES[finding.kind].toLowerCase()}${finding.accepted ? ', accepted' : blocks(finding) ? '' : ', does not block'}] ${finding.id}: ${finding.title}`
	];
	if (finding.detail) lines.push(`  ${finding.detail}`);
	if (finding.evidence?.length) lines.push(`  Seen in: ${finding.evidence.join('; ')}`);
	lines.push(`  Fix: ${finding.fix}`);
	if (finding.alternatives?.length) {
		lines.push('  Ways out:');
		for (const alternative of finding.alternatives) lines.push(`    ${alternativeText(alternative)}`);
	}
	return lines.join('\n');
}

function alternativeText(alternative: Alternative): string {
	const swatches = alternative.swatches?.length ? ` Colours: ${list(alternative.swatches)}.` : '';
	const how = alternative.action
		? ` (apply_fix runs ${alternative.action.tool})`
		: ' (advice only: carry it out with the tool the fix names)';
	return `${alternative.label}. ${alternative.title}: ${alternative.note}${swatches}${how}`;
}

/** How many open findings, by severity, in a phrase. */
export function tallyText(findings: Finding[]): string {
	const count = tally(findings);
	const total = count.blocker + count.should + count.nice;
	if (!total) return 'nothing open';
	return `${total} open: ${count.blocker} blocking, ${count.should} worth fixing, ${count.nice} remark${count.nice === 1 ? '' : 's'}`;
}

const day = (draft: Draft) => draft.published?.at.slice(0, 10) ?? '';

/** " in the studio by mara@…" or " over MCP, confirmed by word"; nothing for a sign-off from before this was kept. */
const signedText = (draft: Draft) => {
	const signed = draft.published?.signed;
	return signed ? ` ${signed.how}` : '';
};

/**
 * Where the sign-off stands, in a sentence, or `undefined` while there is still work before it:
 * signed off, ready to be signed off, or signed off and something has changed or been found since.
 */
export function releaseLine(draft: Draft, states: GateState[], findings: Finding[] = []): string | undefined {
	if (draft.published)
		return isComplete(states)
			? `Signed off on ${day(draft)}${signedText(draft)}: the design system is released.`
			: `Signed off on ${day(draft)}${signedText(draft)}, but since then something was changed or found that holds a gate. Settle what is listed; if the design system should be a draft again, unpublish_brand takes the sign-off back.`;
	if (readyToSignOff(states)) return readyLine(findings);
	return undefined;
}

/**
 * The sign-off is in reach. Findings that block nothing may still be open: they are the person's to
 * see before the sign-off, not extras to skip (the "Next:" line of `guide()` in draft.ts says the same).
 */
function readyLine(findings: Finding[]): string {
	const count = tally(findings);
	const left = count.should + count.nice;
	if (!left)
		return 'Everything is ready: nothing is open, and what is left is the sign-off. Once the person has looked at the whole design system and confirms it, publish_brand signs it off.';
	const parts = [count.should && plural(count.should, 'finding') + ' worth fixing', count.nice && plural(count.nice, 'remark')].filter(Boolean).join(' and ');
	return `Nothing blocks the sign-off any more, but ${parts} ${left === 1 ? 'is' : 'are'} still open, and each is the person's to see before it. Take them to the person one at a time (review_brand lists them); once each is fixed, accepted by the person, or seen and left open by their choice, and the person confirms the whole design system, publish_brand signs it off.`;
}

/** Where the work is now, in a sentence: the gate being worked on, or the sign-off. */
function whereNow(draft: Draft, states: GateState[], findings: Finding[]): string {
	const release = releaseLine(draft, states, findings);
	if (release) return release;
	const current = currentGate(states);
	return current ? `Being worked on: ${current.gate.title}.` : 'Every gate is passed.';
}

/**
 * What a gate needs that a refusal to sign off lists: everything but the sign-off itself, and not
 * the count of earlier gates' findings, which the refusal lists under those gates already.
 */
const workNeeds = (state: GateState, findings: Finding[]) =>
	gateNeeds(state, findings, { before: false }).filter((line) => line !== SIGN_OFF_MISSING);

const SEVERITY_FILTER: Record<Severity, string> = {
	blocker: 'blocking findings',
	should: 'blocking findings and those worth fixing',
	nice: 'findings of every severity'
};

export type ReviewFilter ={ area?: Area; severity?: Severity; include_accepted?: boolean };

/** The review: the findings by gate, with what each gate still needs. */
export function reviewText({ draft, findings, states, sources }: Standing, filter: ReviewFilter = {}): string {
	const matches = (finding: Finding) =>
		(!filter.area || finding.area === filter.area) &&
		(!filter.severity || SEVERITY_RANK[finding.severity] <= SEVERITY_RANK[filter.severity]);
	const shown = findings.filter((finding) => matches(finding) && (filter.include_accepted || !finding.accepted));
	const accepted = findings.filter((finding) => finding.accepted && matches(finding));
	const filtered = [filter.area && `area ${filter.area}`, filter.severity && SEVERITY_FILTER[filter.severity]].filter(Boolean);

	const lines = [
		`Review of ${draft.name}: ${tallyText(findings)}. ${completeness(draft, findings, sources)}% complete.` +
			(filtered.length ? ` Showing only ${filtered.join(', ')}.` : '')
	];
	const release = releaseLine(draft, states, findings);
	if (release) lines.push(release);

	for (const state of states) {
		const here = shown.filter((finding) => gateOf(finding.area) === state.gate.id);
		// With a filter, a gate with nothing to show is left out so the answer stays on what was asked.
		if (filtered.length && !here.length) continue;
		lines.push('', `## ${gateLine(state, states, findings)}`);
		for (const finding of here) lines.push(findingText(finding));
	}

	if (!shown.some((finding) => !finding.accepted)) {
		lines.push(
			'',
			filtered.length
				? `Nothing open matches (${filtered.join(', ')}).`
				: isComplete(states)
					? 'Nothing is open, every gate is passed, and the design system is signed off.'
					: readyToSignOff(states)
						? readyLine(findings)
						: 'No finding is open. What the gates above still need is the work left.'
		);
	}
	if (accepted.length && !filter.include_accepted)
		lines.push(
			'',
			`Accepted as they are (${accepted.length}, not listed; reopen_finding looks again): ${list(
				accepted.map((finding) => {
					const by = acceptedBy(draft, finding.id);
					return by && by.by !== 'unknown' ? `${finding.id} (${by.how})` : finding.id;
				})
			)}.`
		);
	if (shown.some((finding) => !finding.accepted && finding.alternatives?.some((alternative) => alternative.action)))
		lines.push(
			'',
			'To take a way out: apply_fix with the finding id and the label. To keep something as it is after the person looked at it: accept_finding.'
		);
	return lines.join('\n');
}

/** Every gate with its state, the current one, and the publishing state. */
export function gatesText({ draft, findings, states, sources }: Standing): string {
	const current = currentGate(states);
	const lines = [
		`Gates of ${draft.name}: ${states.filter((state) => state.passed).length} of ${states.length} passed, ${completeness(draft, findings, sources)}% complete, ${tallyText(findings)}.`
	];
	for (const state of states) {
		// An existing brand may have a later gate's work done before an earlier one: say so, it only waits.
		const where = state.passed
			? 'passed'
			: state.reached
				? 'being worked on'
				: state.status === 'ready'
					? 'not reached yet, but its own work is done'
					: 'not reached yet';
		lines.push('', `${state.gate.title} (${state.gate.id}): ${where}`);
		lines.push(`  ${state.gate.note}`);
		if (!state.passed) for (const line of gateNeeds(state, findings)) lines.push(`  - ${line}`);
	}
	lines.push('');
	const release = releaseLine(draft, states, findings);
	if (release) lines.push(release);
	else if (current) lines.push(`Being worked on: ${current.gate.title}. review_brand lists its findings with the ways out.`);
	return lines.join('\n');
}

/** The finding with this id, or an error that names the ones that exist. */
export function findFinding(findings: Finding[], id: string): Finding {
	const wanted = id.trim();
	const found = findings.find((finding) => finding.id === wanted);
	if (found) return found;
	const rule = wanted.split(':')[0];
	const near = findings.filter((finding) => finding.rule === rule || finding.id.startsWith(`${rule}:`));
	if (near.length)
		throw new Error(`There is no finding "${wanted}" now. Of that rule there are: ${list(near.map((finding) => finding.id))}.`);
	if (!findings.length) throw new Error(`There is no finding "${wanted}": the audit finds nothing at the moment.`);
	throw new Error(
		`There is no finding "${wanted}" now; it may have been resolved. review_brand lists the current ones (${plural(findings.length, 'finding')}).`
	);
}

/** The alternative with this label (A, B, C; any case), or an error that names the ones there are. */
export function findAlternative(finding: Finding, label: string): Alternative {
	const alternatives = finding.alternatives ?? [];
	if (!alternatives.length)
		throw new Error(`"${finding.id}" has no ready-made ways out. What to do: ${finding.fix}`);
	const wanted = label.trim().toUpperCase();
	const found = alternatives.find((alternative) => alternative.label.toUpperCase() === wanted);
	if (!found)
		throw new Error(`"${finding.id}" has no alternative ${label}. Its ways out: ${list(alternatives.map((alternative) => `${alternative.label} ${alternative.title}`))}.`);
	return found;
}

/** Tools an alternative may not run: they would apply or release the brand behind the person's back. */
const NOT_AS_A_FIX = new Set(['apply_fix', 'publish_brand', 'unpublish_brand', 'start_brand', 'accept_finding', 'reopen_finding']);

/** What changed between two moments of the audit, in lines. */
export function changes(before: Standing, after: Standing, id: string): string[] {
	const lines: string[] = [];
	const still = after.findings.find((finding) => finding.id === id);
	lines.push(
		still
			? still.accepted
				? `"${id}" is still found, and accepted.`
				: `"${id}" is still open: ${still.title}. ${still.detail}`.trim()
			: `"${id}" is resolved.`
	);
	const known = new Set(before.findings.map((finding) => finding.id));
	const fresh = after.findings.filter((finding) => !known.has(finding.id) && !finding.accepted);
	if (fresh.length) lines.push(`New since: ${fresh.map((finding) => `${finding.id} (${finding.severity}): ${finding.title}`).join('; ')}.`);
	const gone = before.findings.filter((finding) => finding.id !== id && !after.findings.some((other) => other.id === finding.id));
	if (gone.length) lines.push(`Also resolved by it: ${list(gone.map((finding) => finding.id))}.`);
	const moved = (passed: boolean) =>
		after.states
			.filter((state, index) => {
				const was = before.states[index];
				return was?.gate.id === state.gate.id && was.passed !== passed && state.passed === passed;
			})
			.map((state) => state.gate.title);
	// One change can let a row of gates through (all of them waited for the one it fixed): one line each way.
	const passed = moved(true);
	const lost = moved(false);
	if (passed.length) lines.push(`${passed.length === 1 ? 'Gate' : 'Gates'} now passed: ${list(passed)}.`);
	if (lost.length) lines.push(`${lost.length === 1 ? 'Gate' : 'Gates'} no longer passed: ${list(lost)}.`);
	lines.push(`The audit now: ${tallyText(after.findings)}.`);
	lines.push(whereNow(after.draft, after.states, after.findings));
	return lines;
}

export type Applied = { text: string; isError: boolean };

/** Runs a finding's alternative as the tool call it carries, and says what the audit says afterwards. */
export async function applyFix(id: string, label: string, origin: string, caller: Caller = {}): Promise<Applied> {
	const before = await standing();
	const finding = findFinding(before.findings, id);
	const alternative = findAlternative(finding, label);
	if (!alternative.action)
		throw new Error(
			`Alternative ${alternative.label} of "${finding.id}" (${alternative.title}) is advice, not a ready-made change: ${alternative.note} Carry it out as the fix says: ${finding.fix}`
		);
	const { tool, input } = alternative.action;
	if (NOT_AS_A_FIX.has(tool)) throw new Error(`Alternative ${alternative.label} of "${finding.id}" would call ${tool}, which a fix may not do.`);
	// Loaded here, not at the top: `call.ts` imports the tool list, which imports this file.
	const { callTool } = await import('../call.ts');
	const result = await callTool(tool, input, origin, caller);
	const head = `${finding.id}, alternative ${alternative.label} (${alternative.title}): ${tool}`;
	if (result.isError)
		return {
			text: `${head} was refused, so nothing changed:\n${result.text}\n\nThe finding is still open. Other ways out: review_brand, or the fix: ${finding.fix}`,
			isError: true
		};
	const after = await standing();
	return { text: [`${head} said:`, result.text, '', ...changes(before, after, finding.id)].join('\n'), isError: false };
}

/** Marks a finding as looked at and kept as it is. */
export async function acceptFinding(id: string, caller: Caller = {}): Promise<string> {
	const before = await standing();
	const finding = findFinding(before.findings, id);
	if (finding.accepted) return `"${finding.id}" is already accepted. reopen_finding looks at it again.`;
	const refusal = refusesAccept(finding);
	if (refusal) throw new Error(refusal);
	personOnly(caller, `accept "${finding.id}" as it is`);
	const signed = signature(caller);
	await updateDraft((draft) => {
		draft.accepted = [...new Set([...(draft.accepted ?? []), finding.id])];
		draft.acceptedBy = { ...draft.acceptedBy, [finding.id]: signed };
	});
	const after = await standing();
	const moved = after.states.filter((state, index) => state.passed && !before.states[index]?.passed).map((state) => state.gate.title);
	return [
		`Accepted as it is: ${finding.id} (${finding.title}). It no longer blocks anything; reopen_finding takes that back.`,
		...(moved.length ? [`Now passed: ${list(moved)}.`] : []),
		`The audit now: ${tallyText(after.findings)}.`,
		whereNow(after.draft, after.states, after.findings)
	].join('\n');
}

/** Takes an "accepted" mark back, so the finding counts again. */
export async function reopenFinding(id: string): Promise<string> {
	const wanted = id.trim();
	const draft = await requireDraft();
	const accepted = draft.accepted ?? [];
	if (!accepted.includes(wanted))
		throw new Error(
			accepted.length
				? `"${wanted}" is not accepted. Accepted are: ${list(accepted)}.`
				: `"${wanted}" is not accepted; nothing is accepted at the moment.`
		);
	const before = await standing();
	await updateDraft((current) => {
		current.accepted = (current.accepted ?? []).filter((other) => other !== wanted);
		if (current.acceptedBy) current.acceptedBy = Object.fromEntries(Object.entries(current.acceptedBy).filter(([key]) => key !== wanted));
	});
	const after = await standing();
	const finding = after.findings.find((other) => other.id === wanted);
	const lost = after.states.filter((state, index) => !state.passed && before.states[index]?.passed).map((state) => state.gate.title);
	return [
		finding
			? `Open again: ${finding.id} (${finding.severity}): ${finding.title}.`
			: `The mark on "${wanted}" is taken back. The audit does not find it any more, so nothing is open because of it.`,
		...(lost.length ? [`No longer passed: ${list(lost)}.`] : []),
		`The audit now: ${tallyText(after.findings)}.`
	].join('\n');
}

const ways = (origin: string) =>
	[
		`The brand kit: ${brandUrl(origin, '/kit')}`,
		`The downloads: ${brandUrl(origin, '/kit/downloads')} (or export_brand)`,
		`For building with it: the MCP address for building, which the brand's people copy on the team page: ${brandUrl(origin, '/team')}`
	].join('\n');

/** Everything that stands before the sign-off, gate by gate, without the sign-off itself. */
function workLeftLines({ states, findings }: Standing): string[] {
	const lines: string[] = [];
	for (const state of states.filter((state) => !state.passed)) {
		const needs = workNeeds(state, findings);
		// A gate held up only by the one before it (or only by the sign-off) has nothing of its own to list.
		if (!needs.length) continue;
		lines.push(`${state.gate.title}${state.reached ? '' : ' (not reached yet)'}:`);
		for (const line of needs) lines.push(`  - ${line}`);
	}
	return lines;
}

/**
 * Signs the design system off: a person has looked at the whole of it and confirms it, and it is
 * released. Only when it is ready, that is when nothing but the sign-off is left.
 */
export async function publishBrand(origin: string, caller: Caller = {}): Promise<Applied> {
	const now = await standing();
	const answer = signOffAnswer(now, origin);
	if (answer) return answer;
	personOnly(caller, 'sign off the design system');
	const signed = signature(caller);
	await updateDraft((current) => {
		current.published = { at: signed.at, signed };
	});
	return {
		text: `${now.draft.name} is signed off${signed.by === 'unknown' ? '' : ` ${signed.how}`}: the whole design system is confirmed and released. The brand kit is public, and the kit and the build server no longer call it a draft.${leftOpen(now.findings)}\n${ways(origin)}`,
		isError: false
	};
}

/** What the sign-off leaves open by the person's choice, as a sentence after the reply; empty when nothing is. */
function leftOpen(findings: Finding[]): string {
	const count = tally(findings);
	const left = count.should + count.nice;
	return left ? ` ${plural(left, 'finding')} that block${left === 1 ? 's' : ''} nothing ${left === 1 ? 'stays' : 'stay'} open as the person chose; review_brand lists ${left === 1 ? 'it' : 'them'}.` : '';
}

/**
 * What `publish_brand` answers without signing off: already signed off, signed off and changed
 * since, or not ready (with everything that is missing, never the sign-off itself). `undefined`
 * when it may sign off.
 */
export function signOffAnswer(now: Standing, origin: string): Applied | undefined {
	const { draft, states } = now;
	if (draft.published) {
		if (isComplete(states))
			return { text: `${draft.name} is already signed off, since ${day(draft)}.\n${ways(origin)}`, isError: false };
		return {
			text: [
				`${draft.name} was signed off on ${day(draft)}, but since then something was changed or found that holds a gate:`,
				...workLeftLines(now),
				'',
				'The sign-off stands; settle these (review_brand lists the findings with their ways out), or unpublish_brand takes it back.'
			].join('\n'),
			isError: true
		};
	}
	if (!readyToSignOff(states)) {
		return {
			text: [
				`${draft.name} cannot be signed off yet: the design system is not ready. Still missing:`,
				...workLeftLines(now),
				'',
				'review_brand lists the findings with their ways out.'
			].join('\n'),
			isError: true
		};
	}
	return undefined;
}

/** Takes the sign-off back; the brand is a draft again. */
export async function unpublishBrand(): Promise<string> {
	const draft = await requireDraft();
	if (!draft.published) return `${draft.name} is not signed off, so there is nothing to take back.`;
	const since = day(draft);
	await updateDraft((current) => {
		delete current.published;
	});
	return `The sign-off of ${draft.name} is taken back (it was signed off on ${since}). It is a draft again, and the kit and the build server say so; publish_brand signs it off again once everything is ready and the person confirms it.`;
}
