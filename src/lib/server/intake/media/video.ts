import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { SeenColor } from '#lib/intake.ts';
import { launchBrowser } from '../../capture/crawl/crawl.ts';
import { liveliness, palette, type Pixels } from './colors.ts';
import { codecName, movieFacts, type MovieFacts } from './mp4.ts';
import { decode } from './pixels.ts';

/**
 * Reads a film: its length, its picture size, a poster frame and the colours of its frames. The
 * film is opened in Playwright's Chromium in a `<video>` and its frames are drawn on a canvas.
 * The open Chromium build cannot decode H.264 or H.265, which most MP4 and MOV files are; for
 * those the file's own boxes still give the length and size (`mp4.ts`), and if `ffmpeg` is
 * installed on this machine it takes the frames instead. Without it the reading says so.
 */

/** Where in the film frames are looked at, as parts of its length. */
const MOMENTS = [0.1, 0.3, 0.5, 0.7, 0.9];

/** The longest side of the poster frame, in pixels. */
const POSTER_SIDE = 1280;

/** The longest side of the small copy of each frame that its colours are taken from. */
const SAMPLE_SIDE = 64;

/** The poster frame's file in the source's folder. */
export const POSTER = 'poster.jpg';

/** A made-up address the browser is given the film at; it never goes to the network. */
const ORIGIN = 'http://film.invalid';

export type FilmReading = {
	seconds?: number;
	width?: number;
	height?: number;
	/** The picture's codec in plain words, where the file says. */
	codec?: string;
	/** The poster frame, written as `POSTER` in the folder given, and where in the film it is. */
	poster?: { file: string; width: number; height: number; at: number };
	colors: SeenColor[];
	/** How many frames the colours come from. */
	frames: number;
	/** What decoded the frames, if anything did. */
	decodedBy?: 'browser' | 'ffmpeg';
	notes: string[];
};

/** `m:ss`, or `h:mm:ss` for a long film. */
export function clock(seconds: number): string {
	const whole = Math.max(0, Math.round(seconds));
	const h = Math.floor(whole / 3600);
	const m = Math.floor((whole % 3600) / 60);
	const s = String(whole % 60).padStart(2, '0');
	return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** A media type the browser will accept for the film, from what the upload said and its name. */
function filmType(name: string, given: string): string {
	if (/^video\//.test(given)) return given === 'video/quicktime' ? 'video/mp4' : given;
	const ext = path.extname(name).slice(1).toLowerCase();
	return ext === 'webm' ? 'video/webm' : 'video/mp4';
}

type BrowserFrames = {
	error?: string;
	seconds?: number;
	width: number;
	height: number;
	frames: { at: number; data: number[]; width: number; height: number }[];
};

/** Opens the film in Chromium and draws frames at the given moments. */
async function framesInBrowser(bytes: Buffer, type: string, folder: string): Promise<{ reading: BrowserFrames; poster?: FilmReading['poster'] }> {
	const browser = await launchBrowser();
	try {
		const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
		// The film is served from memory below; nothing else is fetched from anywhere.
		await context.route('**/*', (route) => route.abort('blockedbyclient'));
		const page = await context.newPage();
		await page.route(`${ORIGIN}/**`, async (route) => {
			const url = new URL(route.request().url());
			if (url.pathname !== '/film')
				return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><video muted playsinline preload="auto" src="/film"></video>' });
			// The media player asks for parts of the file; answering ranges lets it seek without reading it all.
			const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers()['range'] ?? '');
			if (!range) return route.fulfill({ status: 200, contentType: type, headers: { 'accept-ranges': 'bytes' }, body: bytes });
			const start = Math.min(Number(range[1]), bytes.length - 1);
			const end = Math.min(range[2] ? Number(range[2]) : bytes.length - 1, bytes.length - 1);
			return route.fulfill({
				status: 206,
				contentType: type,
				headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${bytes.length}` },
				body: bytes.subarray(start, end + 1)
			});
		});
		await page.goto(`${ORIGIN}/`);

		const reading = await page.evaluate(
			async ({ moments, side }) => {
				const video = document.querySelector('video') as HTMLVideoElement;
				const wait = (events: string[], ms: number) =>
					new Promise<string>((resolve) => {
						const done = (what: string) => {
							clearTimeout(timer);
							for (const event of events) video.removeEventListener(event, handlers[event]);
							video.removeEventListener('error', failed);
							resolve(what);
						};
						const handlers: Record<string, () => void> = {};
						for (const event of events) video.addEventListener(event, (handlers[event] = () => done(event)));
						const failed = () => done('error');
						video.addEventListener('error', failed);
						const timer = setTimeout(() => done('timeout'), ms);
					});
				const problem = () => (video.error ? video.error.message || `media error ${video.error.code}` : 'the film did not load in time');

				if (video.readyState < 1 && (await wait(['loadedmetadata'], 20_000)) !== 'loadedmetadata')
					return { error: problem(), width: 0, height: 0, frames: [] };
				let seconds = video.duration;
				// A recorded WebM often states no length; seeking far past the end makes the player find it.
				if (!Number.isFinite(seconds)) {
					video.currentTime = 1e9;
					await wait(['durationchange', 'seeked'], 8_000);
					seconds = video.duration;
					video.currentTime = 0;
					await wait(['seeked'], 4_000);
				}
				const known = Number.isFinite(seconds) && seconds > 0;
				if (!video.videoWidth) return { seconds: known ? seconds : undefined, width: 0, height: 0, frames: [] };

				const scale = Math.min(1, side / Math.max(video.videoWidth, video.videoHeight));
				const canvas = document.createElement('canvas');
				canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
				canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
				const context = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
				const frames: { at: number; data: number[]; width: number; height: number }[] = [];
				for (const moment of known ? moments : [0]) {
					const at = known ? Math.min(seconds * moment, Math.max(0, seconds - 0.05)) : 0;
					if (Math.abs(video.currentTime - at) > 0.01) {
						video.currentTime = at;
						if ((await wait(['seeked'], 8_000)) !== 'seeked') continue;
					} else if (video.readyState < 2) await wait(['loadeddata'], 8_000);
					context.drawImage(video, 0, 0, canvas.width, canvas.height);
					frames.push({ at, data: Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data), width: canvas.width, height: canvas.height });
				}
				return { seconds: known ? seconds : undefined, width: video.videoWidth, height: video.videoHeight, frames };
			},
			{ moments: MOMENTS, side: SAMPLE_SIDE }
		);
		if (!reading.frames.length) return { reading };

		const best = pickPoster(reading.frames);
		const at = reading.frames[best].at;
		const drawn = await page.evaluate(
			async ({ at, side }) => {
				const video = document.querySelector('video') as HTMLVideoElement;
				if (Math.abs(video.currentTime - at) > 0.01) {
					video.currentTime = at;
					await new Promise((resolve) => {
						video.addEventListener('seeked', resolve, { once: true });
						setTimeout(resolve, 8_000);
					});
				}
				const scale = Math.min(1, side / Math.max(video.videoWidth, video.videoHeight));
				const canvas = document.createElement('canvas');
				canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
				canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
				(canvas.getContext('2d') as CanvasRenderingContext2D).drawImage(video, 0, 0, canvas.width, canvas.height);
				return { url: canvas.toDataURL('image/jpeg', 0.88), width: canvas.width, height: canvas.height };
			},
			{ at, side: POSTER_SIDE }
		);
		const jpeg = Buffer.from(drawn.url.slice(drawn.url.indexOf(',') + 1), 'base64');
		if (!jpeg.length) return { reading };
		await writeFile(path.join(folder, POSTER), jpeg);
		return { reading, poster: { file: POSTER, width: drawn.width, height: drawn.height, at } };
	} finally {
		await browser.close().catch(() => {});
	}
}

/** The frame with the most to see, so the poster is not a black fade or a blank title card. */
function pickPoster(frames: Pixels[]): number {
	let best = 0;
	let score = -1;
	frames.forEach((frame, i) => {
		const value = liveliness(frame);
		if (value > score + 0.01) {
			best = i;
			score = value;
		}
	});
	return best;
}

const run = (command: string, args: string[]) =>
	new Promise<string>((resolve, reject) =>
		execFile(command, args, { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => (error ? reject(error) : resolve(String(stdout))))
	);

let ffmpegThere: Promise<boolean> | undefined;

/** True if `ffmpeg` and `ffprobe` can be run on this machine. Asked once. */
const hasFfmpeg = () =>
	(ffmpegThere ??= Promise.all([run('ffmpeg', ['-version']), run('ffprobe', ['-version'])]).then(
		() => true,
		() => false
	));

type Probed = { seconds?: number; width?: number; height?: number; codec?: string };

/** What ffprobe says about the film. */
async function probe(file: string): Promise<Probed> {
	const out = JSON.parse(
		await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height', '-of', 'json', file])
	) as { format?: { duration?: string }; streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number }[] };
	const picture = out.streams?.find((stream) => stream.codec_type === 'video');
	const seconds = Number(out.format?.duration);
	return { seconds: seconds > 0 ? seconds : undefined, width: picture?.width, height: picture?.height, codec: picture?.codec_name };
}

/** Takes frames with ffmpeg, for a film the browser cannot decode. */
async function framesWithFfmpeg(file: string, seconds: number | undefined, folder: string) {
	const scratch = await mkdtemp(path.join(folder, '.frames-'));
	try {
		const frames: (Pixels & { at: number; file: string; full: { width: number; height: number } })[] = [];
		for (const moment of seconds ? MOMENTS : [0]) {
			const at = seconds ? Math.max(0, Math.min(seconds * moment, seconds - 0.1)) : 0;
			const out = path.join(scratch, `frame-${frames.length}.jpg`);
			try {
				await run('ffmpeg', ['-v', 'error', '-ss', at.toFixed(2), '-i', file, '-frames:v', '1', '-vf', `scale='min(${POSTER_SIDE},iw)':-2`, '-q:v', '3', '-y', out]);
				const decoded = await decode(await readFile(out));
				if (decoded) frames.push({ ...decoded.sample, at, file: out, full: { width: decoded.width, height: decoded.height } });
			} catch {
				// A frame that cannot be taken (past the end of a short film) is left out.
			}
		}
		if (!frames.length) return { frames };
		const best = frames[pickPoster(frames)];
		await writeFile(path.join(folder, POSTER), await readFile(best.file));
		return { frames, poster: { file: POSTER, width: best.full.width, height: best.full.height, at: best.at } };
	} finally {
		await rm(scratch, { recursive: true, force: true });
	}
}

/**
 * Reads the film at `file` (its name and media type as uploaded) and writes its poster frame into
 * `folder`. Never throws for a film it cannot decode: the reading then carries a note instead.
 * Throws only if the file is no film at all.
 */
export async function readFilm(file: string, name: string, type: string, folder: string): Promise<FilmReading> {
	const bytes = await readFile(file);
	const boxes: MovieFacts | undefined = movieFacts(bytes);
	const webm = bytes.length > 4 && bytes.readUInt32BE(0) === 0x1a45dfa3;
	if (!boxes && !webm) throw new Error(`${name} does not look like a film: it is neither an MP4, a MOV nor a WebM file.`);
	if (boxes && !boxes.hasVideo) throw new Error(`${name} holds no picture${boxes.hasAudio ? ', only sound' : ''}.`);

	const notes: string[] = [];
	const codec = boxes?.codec ? codecName(boxes.codec) : undefined;
	let browser: Awaited<ReturnType<typeof framesInBrowser>> | undefined;
	let failure = '';
	try {
		browser = await framesInBrowser(bytes, filmType(name, type), folder);
		failure = browser.reading.error ?? (browser.reading.frames.length ? '' : 'no frame could be drawn');
	} catch (e) {
		failure = e instanceof Error ? e.message.split('\n')[0] : String(e);
	}

	const measured = browser?.reading.seconds ?? boxes?.seconds;
	const seconds = measured ? Math.round(measured * 100) / 100 : undefined;
	const width = browser?.reading.width || boxes?.width;
	const height = browser?.reading.height || boxes?.height;
	if (browser && !failure) {
		const frames = browser.reading.frames;
		return {
			seconds,
			width,
			height,
			codec: codec ?? (webm ? 'WebM' : undefined),
			poster: browser.poster,
			colors: palette(frames.map((pixels) => ({ pixels })), 'frames of the film'),
			frames: frames.length,
			decodedBy: 'browser',
			notes
		};
	}

	const withFfmpeg = await hasFfmpeg();
	if (withFfmpeg) {
		try {
			const probed = await probe(file);
			const taken = await framesWithFfmpeg(file, seconds ?? probed.seconds, folder);
			if (taken.frames.length)
				return {
					seconds: seconds ?? (probed.seconds ? Math.round(probed.seconds * 100) / 100 : undefined),
					width: width ?? probed.width,
					height: height ?? probed.height,
					codec: codec ?? (probed.codec ? codecName(probed.codec) : undefined),
					poster: taken.poster,
					colors: palette(taken.frames.map((pixels) => ({ pixels })), 'frames of the film'),
					frames: taken.frames.length,
					decodedBy: 'ffmpeg',
					notes
				};
		} catch {
			// Falls through to the note below.
		}
	}

	const cannot = codec ? `It is ${codec}, which the browser on this server cannot decode` : 'The browser on this server cannot decode it';
	// "No supported streams" is the browser's way of saying the codec is missing; anything else is worth passing on.
	const reason = !failure || /NO_SUPPORTED_STREAMS|NOT_SUPPORTED|media error 4/i.test(failure) ? '' : ` (${failure})`;
	notes.push(
		`${cannot}${reason}${withFfmpeg ? '' : ', and ffmpeg is not installed here'}, so no poster frame or colours could be taken${
			seconds || width ? '; its length and size come from the file itself' : ''
		}. To bring in its look, upload a few stills from the film as images, or the film as WebM (VP9 or AV1).`
	);
	return { seconds, width, height, codec, colors: [], frames: 0, notes };
}
