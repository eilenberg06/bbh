// Records scenes of the demo video, each into <clips>/NN.mp4 (1920x1080, 30 fps, its exact length).
//   node scripts/demo/record.mjs              every scene
//   node scripts/demo/record.mjs --scene 4    one scene (or --scene 4,5)
// A scene that needs a server gets one of its own (the production build, through
// scripts/with-server.mjs) on a fresh copy of its stage's snapshot, so recording never changes a
// snapshot and any scene can be recorded again alone.
import { spawnSync } from 'node:child_process';
import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import * as config from './config.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const files = (await readdir(path.join(import.meta.dirname, 'scenes'))).filter((f) => /^\d\d-.*\.mjs$/.test(f)).sort();
const args = process.argv.slice(2);
const asked = args.includes('--scene') ? args[args.indexOf('--scene') + 1].split(',').map(Number) : files.map((f) => Number(f.slice(0, 2)));
const inner = args.includes('--inner');

for (const n of asked) {
	const file = files.find((f) => Number(f.slice(0, 2)) === n);
	if (!file) throw new Error(`There is no scene ${n}.`);
	const scene = await import(`./scenes/${file}`);
	if (scene.stage && !inner) {
		const from = config.stages[scene.stage];
		if (!existsSync(path.join(from, 'brands'))) throw new Error(`Scene ${n} needs the stage ${scene.stage} snapshot at ${from} (a data folder with brands/).`);
		const copy = path.join(config.DEMO, 'work-rec', `${config.STANDIN ? 'standin-' : ''}scene-${n}`);
		await rm(copy, { recursive: true, force: true });
		await mkdir(path.dirname(copy), { recursive: true });
		await cp(from, copy, { recursive: true });
		const done = spawnSync(process.execPath, ['scripts/with-server.mjs', '--build', '--data', copy, '--', process.execPath, 'scripts/demo/record.mjs', '--inner', '--scene', String(n)], { cwd: root, stdio: 'inherit' });
		await rm(copy, { recursive: true, force: true });
		if (done.status !== 0) process.exit(done.status ?? 1);
		continue;
	}
	const { closeAll, quit, segmentsOf } = await import('./lib/stage.mjs');
	const { writeClip } = await import('./lib/media.mjs');
	const length = config.lengths[n];
	const began = Date.now();
	console.log(`scene ${n} (${file}), ${length} s`);
	try {
		const cuts = await scene.default(length);
		await closeAll();
		const out = path.join(config.clipsDir, `${String(n).padStart(2, '0')}.mp4`);
		await writeClip(segmentsOf(cuts), out, length);
		console.log(`  -> ${out} (${((Date.now() - began) / 1000).toFixed(0)} s to record)`);
	} finally {
		// A browser that will not close (a page still reading its change stream) must not hold the run.
		await Promise.race([closeAll().then(quit, quit), new Promise((resolve) => setTimeout(resolve, 8000))]);
	}
}
process.exit(0);
