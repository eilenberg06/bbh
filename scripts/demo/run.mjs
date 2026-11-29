// Everything in one go: records every scene (each on a fresh copy of its stage's snapshot), then
// composes the video.  node scripts/demo/run.mjs   (DEMO_STANDIN=1 for the stand-in brands)
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
for (const script of ['record.mjs', 'build.mjs']) {
	const done = spawnSync(process.execPath, [path.join('scripts/demo', script), ...(script === 'record.mjs' ? process.argv.slice(2) : [])], { cwd: root, stdio: 'inherit' });
	if (done.status !== 0) process.exit(done.status ?? 1);
}
