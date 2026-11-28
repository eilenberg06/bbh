// Starts the dev server on a free port with a data folder of its own, runs a command against it,
// and stops the server again. The command finds the server at $BASE_URL and the data at $DATA_DIR.
//
//   node scripts/with-server.mjs [--seed fresh|existing|empty] [--data <dir>] [--keep] -- <command...>
//
// --seed  copies fixtures/<name>/ into the data folder first (default: empty, no brand at all)
// --data  uses this folder instead of a temporary one (it is not deleted afterwards)
// --keep  does not delete the temporary data folder; its path is printed
//
// Always run it through scripts/slot, and never leave a dev server running on your own:
//   scripts/slot node scripts/with-server.mjs --seed fresh -- node /tmp/my-check.mjs
import { spawn } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const split = args.indexOf('--');
if (split < 0 || split === args.length - 1) {
	console.error('usage: node scripts/with-server.mjs [--seed <name>] [--data <dir>] [--keep] -- <command...>');
	process.exit(2);
}
const flags = args.slice(0, split);
const command = args.slice(split + 1);
const flag = (name) => (flags.includes(name) ? flags[flags.indexOf(name) + 1] : undefined);
const seed = flag('--seed') ?? 'empty';
const given = flag('--data');
const keep = flags.includes('--keep');

const root = process.cwd();
const data = given ? path.resolve(given) : await mkdtemp(path.join(tmpdir(), 'bbh-data-'));
if (seed !== 'empty') {
	const from = path.join(root, 'fixtures', seed);
	if (!existsSync(from)) {
		console.error(`There is no fixture "${seed}" (looked in ${from}).`);
		process.exit(2);
	}
	await cp(from, data, { recursive: true });
}

const freePort = () =>
	new Promise((resolve, reject) => {
		const server = createServer();
		server.once('error', reject);
		server.listen(0, '127.0.0.1', () => {
			const { port } = server.address();
			server.close(() => resolve(port));
		});
	});

const port = await freePort();
const base = `http://localhost:${port}`;
const env = {
	...process.env,
	DATA_DIR: data,
	VITE_CACHE_DIR: path.join(root, '.vite-cache'),
	// The sandbox's proxy fills in the real keys for these two hosts; a placeholder is enough.
	ESPRESSO_API_KEY: process.env.ESPRESSO_API_KEY || 'placeholder',
	GRADIUM_API_KEY: process.env.GRADIUM_API_KEY || 'placeholder',
	// Gemini too goes through the proxy (it holds the key). Set GEMINI_API_KEY to an empty string
	// in the environment of this script to run the server as if there were no model at all.
	GEMINI_API_KEY: process.env.GEMINI_API_KEY ?? 'proxy-injected',
	BASE_URL: base,
	// Node's own fetch only goes through the sandbox's proxy when told to (the proxy holds the keys).
	...(process.env.HTTPS_PROXY ? { NODE_USE_ENV_PROXY: '1' } : {})
};
const server = spawn('npx', ['vite', 'dev', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
	cwd: root,
	env,
	stdio: ['ignore', 'pipe', 'pipe'],
	detached: true
});
let log = '';
server.stdout.on('data', (chunk) => (log += chunk));
server.stderr.on('data', (chunk) => (log += chunk));

const stop = () => {
	try {
		process.kill(-server.pid, 'SIGTERM');
	} catch {}
};
process.on('SIGINT', () => (stop(), process.exit(130)));
process.on('SIGTERM', () => (stop(), process.exit(143)));

let up = false;
for (let i = 0; i < 120 && !up; i++) {
	if (server.exitCode !== null) break;
	try {
		up = (await fetch(`${base}/health`)).ok;
	} catch {}
	if (!up) await new Promise((resolve) => setTimeout(resolve, 500));
}
if (!up) {
	console.error(`The dev server did not come up.\n${log}`);
	stop();
	process.exit(1);
}

const child = spawn(command[0], command.slice(1), { cwd: root, env, stdio: 'inherit' });
const code = await new Promise((resolve) => child.on('exit', (status) => resolve(status ?? 1)));
stop();
if (code !== 0 || process.env.SERVER_LOG) console.error(`--- dev server log ---\n${log.slice(-6000)}`);
if (!given && !keep) await rm(data, { recursive: true, force: true });
else console.error(`data folder: ${data}`);
process.exit(code);
