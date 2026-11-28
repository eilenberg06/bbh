import fs from 'node:fs';
import path from 'node:path';
import { DESIGN_SYSTEM_TYPE_URL, saveUploads, type ExportResult } from '../../claude-design/design-system.ts';
import { checkCuration, readCuration, updateCuration, type Curation } from '../../claude-design/curation.ts';
import { designSystemId, exportBrandDesignSystem } from '../../claude-design/from-draft.ts';
import { runDir } from '../../capture/runs.ts';
import { signedFileUrl } from '../../capture/files.ts';
import { requireDraft } from '../../draft.ts';
import { brandUrl } from '../../links.ts';
import { object, type Tool } from '../../tool.ts';

/**
 * The brand built here, taken to Claude Design as a design system: the same files and the same
 * publish steps as `export_claude_design` gives for a raw capture, from the brand as it stands
 * (decided, adopted, repaired). The work is in `claude-design/from-draft.ts`.
 */

const json = (o: unknown) => JSON.stringify(o, null, 2);

/** A signed, expiring link to one exported file, under the brand's address. */
const link = (origin: string, id: string, file: string) => signedFileUrl(brandUrl(origin, ''), id, `design-system/${file}`);

/** The Artifact tool calls that publish the export, as the capture's export gives them. */
function publishSteps(r: ExportResult, id: string, origin: string, systemUrl?: string): string[] {
	const files: Record<string, string> = {};
	for (const f of r.files) if (f !== 'project/design-system.json') files[f] = f;
	const pending = r.uploads.filter((u) => !u.blob);
	const all = [...r.files, ...r.uploads.map((u) => u.path)];
	const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);
	const steps: string[] = [];
	let n = 1;
	steps.push(
		`${n++}. Put the ${all.length} exported files into one folder of yours, <dir> (inside your working directory or scratchpad), keeping their paths.${local ? ` This server runs on your machine: copy ${r.root} to <dir>, or download them:` : ' Download them (the links expire in 24 hours):'}\n\n\`\`\`bash\nDIR=<dir>\n${all.map((f) => `mkdir -p "$DIR/${path.posix.dirname(f)}" && curl -sSf -o "$DIR/${f}" "${link(origin, id, f)}"`).join('\n')}\n\`\`\``
	);
	if (!systemUrl)
		steps.push(
			`${n++}. Create the design system (once): Artifact publish ${json({ type_url: DESIGN_SYSTEM_TYPE_URL, title: r.title, auto_open: 'after_first_write' })}. Keep the url it returns; never pass type_url again.`
		);
	if (pending.length)
		steps.push(
			`${n++}. Upload each asset to the system's asset store, one call per file: Artifact publish {url: <system url>, file_path: <dir>/<path>, asset: true}. Files:\n${pending.map((u) => `   - <dir>/${u.path}`).join('\n')}\n   Then call export_brand_to_claude_design again with systemUrl and uploads (each path and the /_blob/<id> it returned); that rewrites the index with the asset records. Download the new project/design-system.json it links to.`
		);
	steps.push(
		`${n++}. Publish the files in ONE call, the index last (as file_path): Artifact publish ${json({ url: systemUrl || '<system url>', root: '<dir>', file_path: '<dir>/project/design-system.json', files })}`
	);
	steps.push(
		`${n++}. Show the person the link, what the design system holds, the notes, and the open questions (the README lists them for later agents too; each is a finding of review_brand, so fixing it there and exporting again takes it off).`
	);
	return steps;
}

/** Records the blob ids of uploaded assets; answers the paths that were not recognised. */
function recordUploads(id: string, uploads: { path: string; blob: string }[]): { recorded: number; bad: string[] } {
	const outDir = path.join(runDir(id), 'design-system');
	const add: Record<string, { blob: string; size: number; type: string }> = {};
	const bad: string[] = [];
	for (const upload of uploads) {
		const rel = upload.path.replace(/^(.*\/)?project\//, '');
		const abs = path.join(outDir, 'project', rel);
		const blob = /([0-9a-f]{32})/i.exec(upload.blob)?.[1] || upload.blob.replace(/^.*\/_blob\//, '');
		if (!rel.startsWith('assets/') || rel.includes('..') || !fs.existsSync(abs) || !/^[A-Za-z0-9_-]{8,}$/.test(blob)) {
			bad.push(upload.path);
			continue;
		}
		add[rel] = { blob, size: fs.statSync(abs).size, type: '' };
	}
	saveUploads(outDir, add);
	return { recorded: Object.keys(add).length, bad };
}

/** The index of a system that already has content, given or saved before, so its keys and marker are kept. */
function existingIndexOf(id: string, given?: string): Record<string, unknown> | null {
	const outDir = path.join(runDir(id), 'design-system');
	const saved = path.join(outDir, 'existing-index.json');
	if (given) {
		const index = JSON.parse(given);
		if (!index || typeof index !== 'object' || !('createdOnFiles' in index || 'convertedFrom' in index))
			throw new Error('existingIndexJson has no createdOnFiles/convertedFrom marker, so it is not a design-system index; nothing written.');
		fs.mkdirSync(outDir, { recursive: true });
		fs.writeFileSync(saved, json(index));
		return index;
	}
	return fs.existsSync(saved) ? JSON.parse(fs.readFileSync(saved, 'utf8')) : null;
}

export const tools: Tool[] = [
	{
		standalone: true,
		name: 'export_brand_to_claude_design',
		description:
			"Take the brand built here (from an idea, or adopted from its material and repaired) to Claude Design as a design system: the same files the capture's export_claude_design writes (project/: design-system.json index, tokens.json with the light and dark theme, tokens.css, README.md brand book, Button, Card and Cover previews, fonts, logos and pictures), from the brand as it stands. The README carries every decision with its reason and where it came from, and every open finding of review_brand as an open question. Call it when the person wants the brand in Claude Design, best once review_brand has nothing blocking; it works earlier too and says what is still open. Returns signed links to the files (valid for a day) and the exact Artifact tool calls that publish them. Call it again after uploading the assets (with uploads) or after changing the brand.",
		input_schema: object(
			{
				systemUrl: { type: 'string', description: "The design system artifact's url, once created." },
				existingIndexJson: {
					type: 'string',
					description: 'When updating a system that already has content: its project/design-system.json as just read, so its keys and marker are kept.'
				},
				title: { type: 'string', maxLength: 80, description: "The design system's name as it should read (defaults to the brand's name)." },
				tagline: { type: 'string', maxLength: 140, description: "One line in the brand's voice under the name on the cover (defaults to the voice's sample headline)." },
				by: { type: 'string', maxLength: 200, description: 'Who this is made for or by; recorded as lastChange.by.' },
				rules: {
					type: 'array',
					items: { type: 'string', maxLength: 300 },
					maxItems: 40,
					description: "Extra usage rules from the person, written into the README as they are. Replaces the rules given before."
				},
				uploads: {
					type: 'array',
					minItems: 1,
					description: 'After uploading the assets with the Artifact tool (asset: true): each file and the blob it got, so the index names it.',
					items: object({
						path: { type: 'string', description: 'project/assets/<Group>/<file> (or <dir>/project/assets/…)' },
						blob: { type: 'string', description: 'The upload\'s /_blob/<id> url, or the bare id' }
					})
				}
			},
			['systemUrl', 'existingIndexJson', 'title', 'tagline', 'by', 'rules', 'uploads']
		),
		async run(input, { origin }) {
			const draft = await requireDraft();
			const { chosen } = draft;
			if (!chosen.fonts && !chosen.colors && !chosen.roundness && !chosen.surface && !chosen.motion)
				throw new Error(
					`The brand “${draft.name}” has no look yet: none of fonts, colours, roundness, surface or motion is decided, so a design system would be empty. ${draft.path === 'existing' ? 'Adopt the brand from its sources (adopt_brand)' : 'Decide the steps first'}, then export.`
				);
			const id = designSystemId(draft);
			const dir = runDir(id);
			fs.mkdirSync(dir, { recursive: true });
			const patch: Record<string, unknown> = {};
			for (const key of ['title', 'tagline', 'by', 'rules'] as const) if (input[key] !== undefined) patch[key] = input[key];
			const person: Curation = Object.keys(patch).length ? updateCuration(dir, checkCuration(patch)) : readCuration(dir);
			const recorded = input.uploads?.length ? recordUploads(id, input.uploads) : undefined;
			const existingIndex = existingIndexOf(id, input.existingIndexJson);

			const { result: r, notes, published, blocking } = await exportBrandDesignSystem({ draft, origin, person, existingIndex });
			const pending = r.uploads.filter((u) => !u.blob).map((u) => u.path);
			return {
				text: [
					`Exported “${r.title}” as a Claude Design design system${published ? '' : blocking ? ` (a draft: the brand is not published, and ${blocking} finding${blocking === 1 ? '' : 's'} still block${blocking === 1 ? 's' : ''} it)` : ' (the brand is not published yet)'}.`,
					`Tokens: ${r.summary.colors} colours, ${r.summary.textStyles} text styles, ${r.summary.fonts} font files, ${r.summary.spacing} spacing, ${r.summary.radii} radii, ${r.summary.shadows} shadows. Components: ${r.summary.components.join(', ') || 'none'} + Cover. Assets: ${r.summary.assets}.`,
					recorded
						? `\nUploads: ${recorded.recorded} recorded${recorded.bad.length ? `; not recognised (no such exported asset, or a bad id): ${recorded.bad.join(', ')}` : ''}.${pending.length ? ` Still to upload: ${pending.join(', ')}.` : ' Every asset is recorded.'}`
						: '',
					notes.length ? `\nNotes:\n${notes.map((note) => `- ${note}`).join('\n')}` : '',
					r.openQuestions.length
						? `\nOpen questions in the README (findings of review_brand; fix them there, or accept_finding, and export again):\n${r.openQuestions.map((q) => `- ${q.question}`).join('\n')}`
						: '\nNo open questions: every finding is fixed or accepted.',
					`\nPublish steps:\n${publishSteps(r, id, origin, input.systemUrl).join('\n\n')}`
				].join('\n')
			};
		}
	}
];
