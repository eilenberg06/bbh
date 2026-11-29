/**
 * The words of an uploaded text file, whatever encoding it was saved in. Most are UTF-8, but a
 * text exported on Windows is often UTF-16 (with a byte-order mark) or Windows-1252 (Latin-1 with
 * curly quotes), and read as UTF-8 those turn "Bäckerei" into "B�ckerei" or look like a binary
 * file. Throws with a message for the person when the bytes are no text at all.
 */

const decoder = (label: string, fatal = false) => new TextDecoder(label, { fatal });

/** The encoding the bytes are in, as a label `TextDecoder` knows, and how many leading bytes are its mark. */
function encodingOf(bytes: Uint8Array): { label: string; skip: number } {
	if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return { label: 'utf-8', skip: 3 };
	if (bytes[0] === 0xff && bytes[1] === 0xfe) return { label: 'utf-16le', skip: 2 };
	if (bytes[0] === 0xfe && bytes[1] === 0xff) return { label: 'utf-16be', skip: 2 };
	// UTF-16 without a mark: every other byte of Latin text is zero.
	const head = bytes.subarray(0, 4096);
	let evenZeros = 0;
	let oddZeros = 0;
	for (let i = 0; i < head.length; i++) if (head[i] === 0) i % 2 ? oddZeros++ : evenZeros++;
	const half = head.length / 2;
	if (half >= 2 && oddZeros >= half * 0.6 && evenZeros < half * 0.05) return { label: 'utf-16le', skip: 0 };
	if (half >= 2 && evenZeros >= half * 0.6 && oddZeros < half * 0.05) return { label: 'utf-16be', skip: 0 };
	try {
		decoder('utf-8', true).decode(bytes);
		return { label: 'utf-8', skip: 0 };
	} catch {
		// Not UTF-8: Windows-1252 is what almost every other Western text file is, and it never fails.
		return { label: 'windows-1252', skip: 0 };
	}
}

/** The text of the file, and the encoding it was read as. */
export function decodeText(bytes: Uint8Array, name = 'The file'): { text: string; encoding: string } {
	const { label, skip } = encodingOf(bytes);
	const text = decoder(label).decode(bytes.subarray(skip));
	// Control characters other than tabs and line breaks mean a binary file named like a text.
	const control = (text.slice(0, 20_000).match(/[\u0000-\u0008\u000e-\u001f\u007f]/g) ?? []).length;
	if (text.includes('\u0000') || control > Math.max(4, text.slice(0, 20_000).length * 0.01))
		throw new Error(`${name} is not a text file: it holds binary data. Upload it as what it really is, or paste its words as a text.`);
	return { text, encoding: label };
}
