import { createRequire } from 'node:module';
import path from 'node:path';
import { getDocument, InvalidPDFException, PasswordException, VerbosityLevel, type PDFDocumentLoadingTask, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';

/**
 * Opening a PDF with pdf.js in Node. pdf.js runs its parser in the same process here (a "fake
 * worker"); handing it the worker module ourselves means it never has to find the file at run
 * time, which works the same in the dev server and in the built app. Fonts a PDF does not carry
 * (the 14 standard ones) and the decoders for JPEG 2000 and JBIG2 pictures come from the
 * package's own folders.
 */

const shared = globalThis as { pdfjsWorker?: unknown };
shared.pdfjsWorker ??= worker;

const packageDir = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
// pdf.js reads these with `fs.readFile` in Node: plain paths (a file URL does not work), and it
// insists on a forward slash at the end, on Windows too.
const folder = (name: string) => `${path.join(packageDir, name)}/`;

/** The most pixels one picture in a PDF may have to be decoded. */
export const MAX_PICTURE_PIXELS = 6000 * 6000;

/** Opens a PDF, or throws with a message for the person: protected by a password, damaged, not a PDF. */
export async function openPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
	let task: PDFDocumentLoadingTask | undefined;
	try {
		task = getDocument({
			// pdf.js takes the buffer over; a copy keeps the caller's bytes usable.
			data: bytes.slice(),
			// Real font names ("ABCDEF+DMSans-Regular") instead of only "sans-serif".
			fontExtraProperties: true,
			disableFontFace: true,
			useSystemFonts: false,
			standardFontDataUrl: folder('standard_fonts'),
			wasmUrl: folder('wasm'),
			verbosity: VerbosityLevel.ERRORS,
			// A picture inside the PDF larger than this is not decoded (it would take four bytes a pixel):
			// 36 million is a whole A4 page scanned at 600 dpi.
			maxImageSize: MAX_PICTURE_PIXELS
		});
		return await task.promise;
	} catch (e) {
		await task?.destroy().catch(() => {});
		if (e instanceof PasswordException) throw new Error('This PDF is protected by a password, so it cannot be read. Upload a copy without the password.');
		if (e instanceof InvalidPDFException) throw new Error('This file is not a PDF that can be read: it is damaged or only named like one.');
		throw new Error(`This PDF could not be opened: ${e instanceof Error ? e.message : String(e)}`);
	}
}
