import type { Area, Severity } from '#lib/audit.ts';
import { AREAS } from '#lib/brand.ts';
import { object, type Tool } from '../tool.ts';
import {
	acceptFinding,
	applyFix,
	callerOf,
	gatesText,
	publishBrand,
	reopenFinding,
	reviewText,
	standing,
	unpublishBrand
} from './apply.ts';

/**
 * The tools of the audit and the gates: review_brand, apply_fix, accept_finding, reopen_finding,
 * get_gates, publish_brand and unpublish_brand. Their names and inputs are a contract the studio's
 * pages and the method's skills call by.
 */

const AREA_NAMES: Area[] = ['sources', ...AREAS, 'assets'];
const SEVERITIES: Severity[] = ['blocker', 'should', 'nice'];

const FINDING = {
	type: 'string',
	description: "The finding's id exactly as review_brand lists it, for example 'step-open:fonts'."
};

const text = (value: unknown, name: string): string => {
	if (typeof value !== 'string' || !value.trim()) throw new Error(`Give ${name} as text.`);
	return value;
};

export const auditTools: Tool[] = [
	{
		name: 'review_brand',
		description:
			"See what is missing, unclear or wrong in the brand, worked out fresh from the brand and its sources. Call it after adopt_brand, whenever the person asks what is left, and before the sign-off. The findings come grouped by gate (the stages from collecting the material to a complete design system), each with its id, how serious it is, what was seen and where, the fix, and up to three ways out labelled A, B, C; each gate says what it still needs. It changes nothing. Afterwards go through the findings with the person one at a time, most serious first: offer the ways out and take the one they pick with apply_fix, or, if they want to keep something as it is, accept_finding. Filter by area or by severity to keep the answer short.",
		input_schema: object(
			{
				area: {
					type: 'string',
					description: 'Only findings about this part of the brand.',
					enum: AREA_NAMES
				},
				severity: {
					type: 'string',
					description:
						"Only findings at least this serious: 'blocker' (the design system is not complete without it), 'should' (worth fixing) or 'nice' (a remark; the same as no filter).",
					enum: SEVERITIES
				},
				include_accepted: {
					type: 'boolean',
					description: 'Also list in full the findings the person accepted as they are. Default false: they are only named.'
				}
			},
			['area', 'severity', 'include_accepted']
		),
		async run({ area, severity, include_accepted }: { area?: Area; severity?: Severity; include_accepted?: boolean }) {
			if (area !== undefined && !AREA_NAMES.includes(area)) throw new Error(`There is no area "${area}". Areas: ${AREA_NAMES.join(', ')}.`);
			if (severity !== undefined && !SEVERITIES.includes(severity))
				throw new Error(`There is no severity "${severity}". Severities: ${SEVERITIES.join(', ')}.`);
			return { text: reviewText(await standing(), { area, severity, include_accepted: include_accepted === true }) };
		}
	},
	{
		name: 'apply_fix',
		description:
			"Take one of the ready-made ways out of a finding: the alternative's own tool call is run (choose an option, propose colours, keep a decision, and so on), exactly as if it had been called directly. Call it once the person has picked a way out from what review_brand showed; never pick one for them. The reply gives what that tool said and what the audit says now: whether the finding is resolved, findings that are new because of the change, and gates that are passed now. An alternative that is advice only has no tool call and is refused with what to do instead; a finding that is no longer there is refused with the ones that are.",
		input_schema: object({
			finding: FINDING,
			label: { type: 'string', description: 'The label of the way out the person picked: A, B or C.' }
		}),
		async run({ finding, label }: { finding: string; label: string }, context) {
			// The way out runs as whoever asked for it: a person's pick may do what only a person may.
			return applyFix(text(finding, 'the finding id'), text(label, 'the label'), context.origin, callerOf(context));
		}
	},
	{
		name: 'accept_finding',
		description:
			'Record that the person looked at a finding and keeps things as they are: from then on it blocks no gate and is listed as accepted. Call it only when the person said so, for example when a colour was read from the website with low confidence and they confirm it, or when a remark does not matter to them. The mark stays as long as the finding has the same id; reopen_finding takes it back. The reply says whether a gate is passed now.',
		input_schema: object({ finding: FINDING }),
		async run({ finding }: { finding: string }, context) {
			return { text: await acceptFinding(text(finding, 'the finding id'), callerOf(context)) };
		}
	},
	{
		name: 'reopen_finding',
		description:
			'Take back an accept_finding: the finding counts again and may block its gate. Call it when the person changes their mind about something they accepted. The ids that are accepted are named at the end of review_brand.',
		input_schema: object({ finding: FINDING }),
		async run({ finding }: { finding: string }) {
			return { text: await reopenFinding(text(finding, 'the finding id')) };
		}
	},
	{
		name: 'get_gates',
		description:
			'See where the brand stands on the way to a complete design system: every gate in order, whether it is passed, and what it still needs, with how complete the brand is in percent and whether it is signed off. A gate can only be passed once the one before it is. It changes nothing. Call it to tell the person where they are; review_brand gives the findings behind each gate with their ways out.',
		input_schema: object({}),
		async run() {
			return { text: gatesText(await standing()) };
		}
	},
	{
		name: 'publish_brand',
		description:
			"Sign off the design system once the person has looked at the whole of it and confirms it: the brand kit becomes public and the build server stops calling it a draft. It is refused, changing nothing, unless everything but the sign-off is passed; the refusal lists what is still missing, gate by gate. Once it is signed off, give the person the addresses in the reply. unpublish_brand takes the sign-off back.",
		input_schema: object({}),
		async run(_input, context) {
			return publishBrand(context.origin, callerOf(context));
		}
	},
	{
		name: 'unpublish_brand',
		description:
			'Take the sign-off back: the brand is a draft again, and the kit and the build server say so. Call it only when the person asks for it, for example before larger changes. publish_brand signs it off again once everything is ready.',
		input_schema: object({}),
		async run() {
			return { text: await unpublishBrand() };
		}
	}
];
