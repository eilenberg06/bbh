// The ffmpeg side: cuts the recorded WebM clips at their markers, puts three panes side by side,
// and joins the pieces of a scene into one 1920x1080, 30 fps clip of an exact length.
import { spawn } from 'node:child_process';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';

export const FFMPEG = process.env.FFMPEG || '/usr/bin/ffmpeg';
const X264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', '30'];

export function run(command, args, { quiet = true } = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
		let out = '';
		let err = '';
		child.stdout.on('data', (c) => (out += c));
		child.stderr.on('data', (c) => (err += c));
		child.on('exit', (code) => (code === 0 ? resolve(out) : reject(new Error(`${command} ${args.join(' ')}\n${err.slice(-3000)}`))));
		if (!quiet) child.stderr.pipe(process.stderr);
	});
}

export const ffmpeg = (args) => run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', ...args]);
export const duration = async (file) => Number(await run('ffprobe', ['-v', '0', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]));

/**
 * One piece of a scene: `inputs` are one WebM (full screen) or three (panes), each `{ file, from }`
 * with `from` the second in that file where the piece starts; `seconds` is how long it lasts. A
 * piece shorter than asked holds its last frame.
 */
async function piece(segment, out) {
	const { inputs, seconds } = segment;
	const args = [];
	for (const input of inputs) args.push('-ss', input.from.toFixed(3), '-i', input.file);
	const w = 1920 / inputs.length;
	const each = inputs.map((_, i) => `[${i}:v]fps=30,scale=${w}:1080:flags=lanczos,setsar=1,tpad=stop_mode=clone:stop_duration=${Math.ceil(seconds)}[v${i}]`);
	const join = inputs.length > 1 ? `${inputs.map((_, i) => `[v${i}]`).join('')}hstack=inputs=${inputs.length}[v]` : '[v0]null[v]';
	await ffmpeg([...args, '-filter_complex', [...each, join].join(';'), '-map', '[v]', '-t', seconds.toFixed(3), '-an', ...X264, out]);
}

/** Writes a scene's clip from its pieces, padded or cut to exactly `length` seconds. */
export async function writeClip(segments, out, length) {
	await mkdir(path.dirname(out), { recursive: true });
	const total = segments.reduce((sum, s) => sum + s.seconds, 0);
	// The last piece takes up whatever the scene has left, so the scene is exact.
	segments[segments.length - 1].seconds += length - total;
	if (segments[segments.length - 1].seconds <= 0) throw new Error(`The pieces before the last already fill the scene (${total.toFixed(1)} s of ${length} s).`);
	const parts = [];
	for (const [i, segment] of segments.entries()) {
		const part = out.replace(/\.mp4$/, `.part${i}.mp4`);
		await piece(segment, part);
		parts.push(part);
	}
	if (parts.length === 1) await ffmpeg(['-i', parts[0], '-c', 'copy', out]);
	else {
		const list = out.replace(/\.mp4$/, '.txt');
		await writeFile(list, parts.map((p) => `file '${p}'`).join('\n'));
		await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-t', String(length), '-an', ...X264, out]);
		await rm(list);
	}
	for (const part of parts) await rm(part);
	return out;
}
