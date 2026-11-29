/**
 * Checks a tool call's input against the tool's schema and says what is wrong in words a model
 * can act on: which field is missing, which one the tool does not take and which ones it does,
 * which values an enum allows. The SDK's own validator answers with JSON Schema paths
 * ("data/step must be equal to one of the allowed values"), which leaves the caller guessing.
 * Used by both MCP endpoints (as the validator of `fromJsonSchema`) and by `callTool`.
 *
 * The schemas here are all made by `object()` in `tool.ts`, so only what that uses is checked:
 * object, array, string, integer, number, boolean, enum, required, additionalProperties: false,
 * minimum/maximum and minItems/maxItems. Anything else is left alone rather than refused.
 */

type Schema = {
	type?: string;
	properties?: Record<string, Schema>;
	required?: string[];
	additionalProperties?: boolean;
	items?: Schema;
	enum?: unknown[];
	minimum?: number;
	maximum?: number;
	minItems?: number;
	maxItems?: number;
};

const shown = (value: unknown) => {
	const text = JSON.stringify(value);
	return text === undefined ? String(value) : text.length > 40 ? `${text.slice(0, 40)}...` : text;
};

const KIND: Record<string, string> = {
	string: 'a text',
	integer: 'a whole number',
	number: 'a number',
	boolean: 'true or false',
	array: 'a list',
	object: 'an object'
};

function typeOk(type: string | undefined, value: unknown): boolean {
	switch (type) {
		case 'string':
			return typeof value === 'string';
		case 'integer':
			return Number.isInteger(value);
		case 'number':
			return typeof value === 'number' && Number.isFinite(value);
		case 'boolean':
			return typeof value === 'boolean';
		case 'array':
			return Array.isArray(value);
		case 'object':
			return typeof value === 'object' && value !== null && !Array.isArray(value);
		default:
			return true;
	}
}

/** Every problem with `value`, each a sentence; empty when it fits. */
export function inputProblems(given: object, value: unknown, at = ''): string[] {
	const schema = given as Schema;
	const name = at || 'the input';
	if (!typeOk(schema.type, value)) return [`${name} must be ${KIND[schema.type!] ?? schema.type}, not ${shown(value)}.`];
	if (schema.enum && !schema.enum.includes(value))
		return [`${name} must be one of ${schema.enum.map((entry) => shown(entry)).join(', ')}, not ${shown(value)}.`];
	const problems: string[] = [];
	if (typeof value === 'number') {
		if (schema.minimum !== undefined && value < schema.minimum) problems.push(`${name} must be at least ${schema.minimum}.`);
		if (schema.maximum !== undefined && value > schema.maximum) problems.push(`${name} must be at most ${schema.maximum}.`);
	}
	if (Array.isArray(value)) {
		if (schema.minItems !== undefined && value.length < schema.minItems) problems.push(`${name} needs at least ${schema.minItems} entries.`);
		if (schema.maxItems !== undefined && value.length > schema.maxItems) problems.push(`${name} takes at most ${schema.maxItems} entries.`);
		if (schema.items) value.forEach((entry, index) => problems.push(...inputProblems(schema.items!, entry, `${at || 'list'}[${index}]`)));
	}
	if (schema.type === 'object' && typeOk('object', value)) {
		const record = value as Record<string, unknown>;
		const properties = schema.properties ?? {};
		const prefix = at ? `${at}.` : '';
		const missing = (schema.required ?? []).filter((key) => record[key] === undefined);
		if (missing.length) problems.push(`Missing: ${missing.map((key) => `${prefix}${key}`).join(', ')}.`);
		const unknown = schema.additionalProperties === false ? Object.keys(record).filter((key) => !(key in properties)) : [];
		if (unknown.length)
			problems.push(
				`${unknown.map((key) => `${prefix}${key}`).join(', ')} ${unknown.length === 1 ? 'is' : 'are'} not taken here; ${at ? `${at} takes` : 'this tool takes'} ${Object.keys(properties).join(', ') || 'no input at all'}.`
			);
		for (const [key, entry] of Object.entries(record))
			if (entry !== undefined && properties[key]) problems.push(...inputProblems(properties[key], entry, `${prefix}${key}`));
	}
	return problems;
}

/** The whole answer for a call whose input does not fit, ending with what to do. */
export const inputError = (problems: string[]) =>
	`${problems.slice(0, 8).join(' ')}${problems.length > 8 ? ` (and ${problems.length - 8} more)` : ''} Nothing was done: call the tool again with the input fixed.`;

/**
 * A validator in the shape `fromJsonSchema` takes (the SDK's `jsonSchemaValidator`): the same
 * check, with the answer above as its message.
 */
export const plainValidator = {
	getValidator<T>(schema: unknown) {
		return (data: unknown) => {
			const problems = inputProblems(schema as object, data ?? {});
			return problems.length
				? { valid: false as const, data: undefined, errorMessage: inputError(problems) }
				: { valid: true as const, data: (data ?? {}) as T, errorMessage: undefined };
		};
	}
};
