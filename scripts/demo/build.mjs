// Composes the clips that exist into the video: the scenes in order with hard cuts (a scene that
// was not recorded is black for its length), the narration at its times, the captions burned in
// while each line is spoken, and exactly the configured length.
//   node scripts/demo/build.mjs
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as config from './config.mjs';
import { duration, ffmpeg } from './lib/media.mjs';

const FONT = process.env.CAPTION_FONT || '/usr/share/fonts/opentype/inter/Inter-Medium.otf';
const scenes = Object.keys(config.lengths).map(Number).sort((a, b) => a - b);
const total = scenes.reduce((sum, n) => sum + config.lengths[n], 0);
if (total !== 120) console.warn(`The scene lengths add up to ${total} s, not 120.`);
const work = path.join(config.clipsDir, 'build');
await mkdir(work, { recursive: true });
await mkdir(path.dirname(config.output), { recursive: true });

// The scenes, one after the other.
const args = [];
const parts = [];
for (const [i, n] of scenes.entries()) {
	const clip = path.join(config.clipsDir, `${String(n).padStart(2, '0')}.mp4`);
	if (existsSync(clip)) args.push('-i', clip);
	else {
		console.warn(`Scene ${n} has no clip yet: black for ${config.lengths[n]} s.`);
		args.push('-f', 'lavfi', '-t', String(config.lengths[n]), '-i', 'color=c=black:s=1920x1080:r=30');
	}
	parts.push(`[${i}:v]fps=30,scale=1920:1080,setsar=1,format=yuv420p,trim=duration=${config.lengths[n]},setpts=PTS-STARTPTS[s${i}]`);
}
let video = `${parts.join(';')};${scenes.map((_, i) => `[s${i}]`).join('')}concat=n=${scenes.length}:v=1:a=0[cut]`;

// The narration and its captions.
const voices = [];
const timeline = [];
let last = 'cut';
for (const n of scenes) {
	const name = String(n).padStart(2, '0');
	const wav = path.join(config.voDir, `${name}.wav`);
	if (!existsSync(wav) || config.narration[n] === undefined) continue;
	const from = config.narration[n];
	const to = from + (await duration(wav));
	const index = args.filter((a) => a === '-i').length;
	args.push('-i', wav);
	voices.push(`[${index}:a]aresample=48000,adelay=${Math.round(from * 1000)}:all=1[a${n}]`);
	const words = (await readFile(path.join(config.voDir, `${name}.txt`), 'utf8')).trim();
	const caption = path.join(work, `${name}.txt`);
	await writeFile(caption, words);
	video += `;[${last}]drawtext=fontfile=${FONT}:textfile=${caption}:fontsize=30:fontcolor=white:box=1:boxcolor=black@0.62:boxborderw=14:x=(w-text_w)/2:y=h-78:enable='between(t,${from.toFixed(2)},${(to + 0.35).toFixed(2)})'[c${n}]`;
	last = `c${n}`;
	timeline.push({ scene: n, voice: [from, to], words });
}
const audio = voices.length
	? `${voices.join(';')};${voices.map((v) => v.match(/\[a\d+\]$/)[0]).join('')}amix=inputs=${voices.length}:normalize=0:duration=longest,loudnorm=I=-16:TP=-1.5:LRA=11,apad[a]`
	: 'anullsrc=r=48000:cl=stereo[a]';

await ffmpeg([
	...args,
	'-filter_complex', `${video};${audio}`,
	'-map', `[${last}]`, '-map', '[a]',
	'-t', String(total),
	'-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', '30',
	'-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
	'-movflags', '+faststart',
	config.output
]);

let at = 0;
console.log(`\n${config.output}  (${(await duration(config.output)).toFixed(2)} s)`);
for (const n of scenes) {
	const line = timeline.find((t) => t.scene === n);
	console.log(`  scene ${String(n).padStart(2)}  ${at.toFixed(1).padStart(5)} to ${(at + config.lengths[n]).toFixed(1).padStart(5)}${line ? `   voice ${line.voice[0].toFixed(1)} to ${line.voice[1].toFixed(1)}  "${line.words}"` : ''}`);
	at += config.lengths[n];
}
