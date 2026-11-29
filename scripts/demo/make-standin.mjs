// Makes stand-in data for developing the video before the real snapshots exist: the fixtures'
// brands under the three real slugs, as the three stages. Run through with-server (see README):
//   node scripts/demo/make-standin.mjs            builds stage 1 and 3 folders, then starts servers for the rest
import { spawnSync } from 'node:child_process';
import { cp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

process.env.DEMO_STANDIN = '1';
const config = await import('./config.mjs');
const root = path.resolve(import.meta.dirname, '../..');
const inner = process.argv[2];

if (!inner) {
	const fill = async (stage, fixture) => {
		await rm(config.stages[stage], { recursive: true, force: true });
		for (const brand of config.brands) await cp(path.join(root, 'fixtures', fixture), path.join(config.stages[stage], 'brands', brand.slug), { recursive: true });
	};
	const only = process.env.STANDIN_ONLY?.split(',') ?? ['1', '2', '3'];
	if (only.includes('1')) await fill(1, 'existing');
	if (only.includes('2')) await fill(2, 'existing');
	if (only.includes('3')) await fill(3, 'fresh');
	for (const stage of ['2', '3', '2b'].filter((s) => only.includes(s) || (s === '2b' && only.includes('2')))) {
		const folder = config.stages[stage[0]];
		const done = spawnSync(process.execPath, ['scripts/with-server.mjs', '--build', '--data', folder, '--', process.execPath, 'scripts/demo/make-standin.mjs', stage], { cwd: root, stdio: 'inherit' });
		if (done.status !== 0) process.exit(done.status ?? 1);
	}
	// Sessions and rate limits of the run are not part of a snapshot.
	for (const stage of [2, 3]) for (const file of ['sessions.json', 'rate-limits.json']) await rm(path.join(config.stages[stage], file), { force: true });
} else {
	const { act, asFetch, json } = await import('../lib/as.mjs');
	for (const brand of config.brands) {
		const at = { brand: `${process.env.BASE_URL}/b/${brand.slug}` };
		if (inner === '2') {
			const reply = await act('adopt_brand', {}, at);
			console.log(brand.slug, 'adopted:', reply.text.slice(0, 200).replace(/\n/g, ' '));
		} else if (inner === '2b') {
			// As the real stage 2 is prepared: nothing left to write, colours and typography on the table.
			await act('set_strategy', { vision: 'Every neighbourhood has a bakery that takes its time, and people plan their morning around it.' }, at);
			const imagery = { step: 'imagery', written: { summary: 'Warm morning light on bread, flour and hands, photographed close and without styling.', attributes: ['natural light', 'close', 'warm', 'unstyled'] } };
			await json(await asFetch('/studio/api/suggest', { ...at, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(imagery) }));
			for (const body of [{ step: 'colors', anchor: '#b4472b' }, { step: 'fonts' }]) {
				const suggestion = await json(await asFetch('/studio/api/suggest', { ...at, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
				for (const call of suggestion.calls) console.log(brand.slug, call.tool, (await act(call.tool, call.input, at)).isError ? 'refused' : 'done');
			}
			// Every finding that can be accepted is, so the guide goes from the two steps to the sign-off.
			const { studioState } = await import('../lib/as.mjs');
			for (const finding of (await studioState(at)).findings ?? []) {
				const reply = await act('accept_finding', { finding: finding.id }, at);
				console.log(brand.slug, 'accept', finding.id, reply.isError ? `refused: ${reply.text.slice(0, 80)}` : 'done');
			}
		} else {
			await act('rename_brand', { name: brand.name }, at).catch((e) => console.log(String(e).slice(0, 200)));
			const reply = await act('publish_brand', {}, at);
			console.log(brand.slug, 'signed off:', reply.isError, reply.text.slice(0, 300).replace(/\n/g, ' '));
		}
	}
	void readFile; void writeFile; void mkdir;
}
