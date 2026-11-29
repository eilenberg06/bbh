// Starts the dev server (or the built one) on a free port with a data folder of its own, runs a
// command against it, and stops the server again.
//
//   node scripts/with-server.mjs [--seed fresh|existing|empty] [--second <fixture>] [--data <dir>] [--keep]
//                                [--build] [--proxy <public host>] -- <command...>
//
// --seed    copies fixtures/<name>/ into the brand `demo` (<data>/brands/demo/). Without it, or
//           with `empty`, `demo` is an empty brand (for a new data folder; with --data nothing is added)
// --second  copies fixtures/<name>/ into a second brand, `other` (<data>/brands/other/)
// --data    uses this folder instead of a temporary one (it is not deleted afterwards). A folder
//           that holds one brand at its root, as before there were many brands, is moved into
//           brands/<slug of its name>/ when the server starts
// --keep    does not delete the temporary data folder; its path is printed
// --build   runs the production build (`node build`, from build/; run `npm run build` first) instead
//           of `vite dev`, with the Dockerfile's BODY_SIZE_LIMIT. Every check script works unchanged
//           against it: point it there by adding this flag, nothing else
// --proxy   puts a small reverse proxy in front, as Railway's edge is documented to be: it sets
//           (overwriting what the caller sent) `x-forwarded-host` to the public host name,
//           `x-forwarded-proto: https`, and `x-real-ip` and `x-forwarded-for` to the visitor's
//           address, and the server is started with the Dockerfile's PROTOCOL_HEADER, HOST_HEADER
//           and ADDRESS_HEADER instead of ORIGIN (set ORIGIN in the environment to try that way).
//           $BASE_URL is then the proxy's local address, and the server writes
//           https://<public host>/... into its replies. A request
//           with the header `x-test-client: <address>` reaches the server as if from that address
//           (to try per-visitor limits); the proxy takes that header off. Best with --build
//
// The command gets, beside $DATA_DIR:
//   $BASE_URL     the server (`/`, `/health`, sign-in: the routes that belong to no brand)
//   $BRAND_URL    the brand `demo`: $BRAND_URL/studio/api/state, $BRAND_URL/kit, ...
//   $BRAND2_URL   the brand `other`
//   $AUTH_COOKIE  a cookie that signs a request in as one of our team (an admin), for this run only
//   $SERVER_URL   the server itself (the same as $BASE_URL unless --proxy), $SERVER_PID its process
//                 (with --build the Node server; in dev the npx that started Vite)
// Brand routes answer only under a brand's address and only to someone let in, so a script sends
// the cookie; scripts/lib/as.mjs does both (`brandFetch`, `act`).
//
// Always run it through scripts/slot, and never leave a dev server running on your own:
//   scripts/slot node scripts/with-server.mjs --seed fresh -- node /tmp/my-check.mjs
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const split = args.indexOf('--');
if (split < 0 || split === args.length - 1) {
	console.error('usage: node scripts/with-server.mjs [--seed <name>] [--second <name>] [--data <dir>] [--keep] -- <command...>');
	process.exit(2);
}
const flags = args.slice(0, split);
const command = args.slice(split + 1);
const flag = (name) => (flags.includes(name) ? flags[flags.indexOf(name) + 1] : undefined);
const seed = flag('--seed') ?? 'empty';
const second = flag('--second');
const given = flag('--data');
const keep = flags.includes('--keep');
const built = flags.includes('--build');
const publicHost = flag('--proxy');

const root = process.cwd();
if (built && !existsSync(path.join(root, 'build', 'index.js'))) {
	console.error('There is no build: run `npm run build` (through scripts/slot) first.');
	process.exit(2);
}
const data = given ? path.resolve(given) : await mkdtemp(path.join(tmpdir(), 'bbh-data-'));

async function seedBrand(fixture, slug) {
	const from = path.join(root, 'fixtures', fixture);
	if (!existsSync(from)) {
		console.error(`There is no fixture "${fixture}" (looked in ${from}).`);
		process.exit(2);
	}
	// A folder under brands/ without meta.json is adopted at start, with its name as slug.
	await cp(from, path.join(data, 'brands', slug), { recursive: true });
}
if (seed !== 'empty') await seedBrand(seed, 'demo');
else if (!given) await mkdir(path.join(data, 'brands', 'demo'), { recursive: true });
if (second) await seedBrand(second, 'other');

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
const local = `http://localhost:${port}`;
const proxyPort = publicHost ? await freePort() : undefined;
const base = publicHost ? `http://127.0.0.1:${proxyPort}` : local;
// The server counts a request with this cookie as an admin, only for this run.
const testSession = randomBytes(24).toString('base64url');
const env = {
	...process.env,
	DATA_DIR: data,
	TEST_SESSION: testSession,
	VITE_CACHE_DIR: path.join(root, '.vite-cache'),
	// The sandbox's proxy fills in the real keys for these two hosts; a placeholder is enough.
	ESPRESSO_API_KEY: process.env.ESPRESSO_API_KEY || 'placeholder',
	GRADIUM_API_KEY: process.env.GRADIUM_API_KEY || 'placeholder',
	// Gemini too goes through the proxy (it holds the key). Set GEMINI_API_KEY to an empty string
	// in the environment of this script to run the server as if there were no model at all.
	GEMINI_API_KEY: process.env.GEMINI_API_KEY ?? 'proxy-injected',
	BASE_URL: base,
	BRAND_URL: `${base}/b/demo`,
	BRAND2_URL: `${base}/b/other`,
	AUTH_COOKIE: `bbh_test=${testSession}`,
	// Node's own fetch only goes through the sandbox's proxy when told to (the proxy holds the keys).
	...(process.env.HTTPS_PROXY ? { NODE_USE_ENV_PROXY: '1' } : {})
};
// What only the server gets: where it listens and how it learns its own address.
// CAPTURE_ALLOW_LOCAL lets the capture open the local fixture site; ALLOW_TEST_SESSION lets the
// production build honour TEST_SESSION. Both are for tests only and never set on a host.
// DEV_AUTH_BYPASS is forced off: the checks look at what the anonymous and strangers get, whatever .env says.
const serverEnv = { ...env, PORT: String(port), HOST: '127.0.0.1', CAPTURE_ALLOW_LOCAL: '1', ALLOW_TEST_SESSION: '1', DEV_AUTH_BYPASS: '' };
if (built) serverEnv.BODY_SIZE_LIMIT = process.env.BODY_SIZE_LIMIT || '200M';
if (publicHost) {
	// As in the Dockerfile: the address comes from the proxy's headers unless ORIGIN is given.
	Object.assign(serverEnv, { PROTOCOL_HEADER: 'x-forwarded-proto', HOST_HEADER: 'x-forwarded-host', ADDRESS_HEADER: 'x-real-ip' });
	delete serverEnv.ORIGIN;
	if (process.env.ORIGIN) serverEnv.ORIGIN = process.env.ORIGIN;
} else if (built) serverEnv.ORIGIN = process.env.ORIGIN || local;
const server = built
	? spawn(process.execPath, ['build'], { cwd: root, env: serverEnv, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
	: spawn('npx', ['vite', 'dev', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
			cwd: root,
			env: serverEnv,
			stdio: ['ignore', 'pipe', 'pipe'],
			detached: true
		});
const proxy = publicHost ? await startProxy(proxyPort, port, publicHost) : undefined;
// The command may also reach the server itself, past the proxy, and see its process.
Object.assign(env, { SERVER_URL: local, SERVER_PID: String(server.pid) });
let log = '';
server.stdout.on('data', (chunk) => (log += chunk));
server.stderr.on('data', (chunk) => (log += chunk));

const stop = () => {
	proxy?.close();
	proxy?.closeAllConnections();
	try {
		process.kill(-server.pid, 'SIGTERM');
	} catch {}
};
/**
 * Waits for the server to be gone. The built server answers a stop signal by finishing its open
 * requests, and its timers and open streams can keep the process alive after that, so one that is
 * still there after five seconds is killed: no run may leave a server behind.
 */
const gone = async () => {
	const alive = () => server.exitCode === null && server.signalCode === null;
	for (let i = 0; i < 50 && alive(); i++) await new Promise((resolve) => setTimeout(resolve, 100));
	if (!alive()) return;
	try {
		process.kill(-server.pid, 'SIGKILL');
	} catch {}
};
const interrupted = (code) => {
	stop();
	void gone().then(() => process.exit(code));
};
process.on('SIGINT', () => interrupted(130));
process.on('SIGTERM', () => interrupted(143));

let up = false;
for (let i = 0; i < 120 && !up; i++) {
	if (server.exitCode !== null) break;
	try {
		up = (await fetch(`${base}/health`)).ok;
	} catch {}
	if (!up) await new Promise((resolve) => setTimeout(resolve, 500));
}
if (!up) {
	console.error(`The ${built ? 'built' : 'dev'} server did not come up.\n${log}`);
	stop();
	await gone();
	process.exit(1);
}

const child = spawn(command[0], command.slice(1), { cwd: root, env, stdio: 'inherit' });
const code = await new Promise((resolve) => child.on('exit', (status) => resolve(status ?? 1)));
stop();
await gone();
if (code !== 0 || process.env.SERVER_LOG) console.error(`--- ${built ? 'built' : 'dev'} server log ---\n${log.slice(-6000)}`);
if (!given && !keep) await rm(data, { recursive: true, force: true });
else console.error(`data folder: ${data}`);
process.exit(code);

/**
 * A reverse proxy as Railway's edge behaves, on 127.0.0.1:`listen`, to the server on `target`:
 * the forwarded host, protocol and address are set, whatever the caller sent. It streams both
 * ways (server-sent events, uploads) and keeps no timeout of its own.
 */
async function startProxy(listen, target, host) {
	const http = await import('node:http');
	const front = http.createServer((request, response) => {
		const visitor = String(request.headers['x-test-client'] || request.socket.remoteAddress);
		const headers = { ...request.headers, 'x-forwarded-proto': 'https', 'x-forwarded-host': host, 'x-real-ip': visitor, 'x-forwarded-for': visitor };
		delete headers['x-test-client'];
		const upstream = http.request({ host: '127.0.0.1', port: target, method: request.method, path: request.url, headers }, (answer) => {
			response.writeHead(answer.statusCode ?? 502, answer.headers);
			answer.pipe(response);
		});
		upstream.on('error', () => (response.headersSent ? response.destroy() : response.writeHead(502).end('bad gateway')));
		request.pipe(upstream);
		response.on('close', () => upstream.destroy());
	});
	await new Promise((resolve) => front.listen(listen, '127.0.0.1', resolve));
	return front;
}
