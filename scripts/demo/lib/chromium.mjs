// Starts the Chromium the recording uses: the sandbox's own where Playwright's download is not
// there, and through the machine's proxy (for a brand's Google Fonts) where one is set.
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { DEMO } from '../config.mjs';

/**
 * Playwright records video with an ffmpeg of its own, looked for under the exact revision this
 * Playwright names. Where the machine does not have that revision (the sandbox has an older one,
 * which lacks the VP9 encoder this Playwright asks for), a folder outside the repository is made
 * that offers the system's ffmpeg under the expected name; nothing is downloaded. Where there is
 * no system ffmpeg either, run `npx playwright install ffmpeg`.
 */
function offerFfmpeg() {
	const home = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
	const system = process.env.FFMPEG || '/usr/bin/ffmpeg';
	if (!existsSync(home) || !existsSync(system)) return;
	const require = createRequire(import.meta.url);
	const core = path.dirname(require.resolve('playwright-core/package.json'));
	const wanted = JSON.parse(readFileSync(path.join(core, 'browsers.json'), 'utf8')).browsers.find((b) => b.name === 'ffmpeg')?.revision;
	if (!wanted || existsSync(path.join(home, `ffmpeg-${wanted}`))) return;
	const own = path.join(DEMO, 'pw-browsers');
	const folder = path.join(own, `ffmpeg-${wanted}`);
	mkdirSync(folder, { recursive: true });
	for (const name of readdirSync(home)) if (!name.startsWith('ffmpeg-') && !existsSync(path.join(own, name))) symlinkSync(path.join(home, name), path.join(own, name));
	writeFileSync(path.join(folder, 'ffmpeg-linux'), `#!/bin/sh\nexec ${system} "$@"\n`, { mode: 0o755 });
	for (const mark of ['INSTALLATION_COMPLETE', 'DEPENDENCIES_VALIDATED']) writeFileSync(path.join(folder, mark), '');
	process.env.PLAYWRIGHT_BROWSERS_PATH = own;
}
offerFfmpeg();
// Imported only now: Playwright reads where its browsers are when it is loaded.
const { chromium } = await import('playwright');

export function launchChromium() {
	const local = process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium';
	const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
	return chromium.launch({
		...(existsSync(local) ? { executablePath: local } : {}),
		...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
		args: ['--hide-scrollbars', '--force-color-profile=srgb', '--font-render-hinting=none']
	});
}
