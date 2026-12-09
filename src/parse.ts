/** Finding footnote markers and footnote definitions in one note's text. Pure functions with no Obsidian APIs. */

/** A footnote marker in the text, like `[^1]`. */
export interface FootnoteRef {
	/** The label as written, without `[^` and `]`. */
	label: string;
	/** The label the marker is matched by: lowercase. */
	key: string;
	/** Offset of the `[`. */
	start: number;
	/** Offset just past the `]`. */
	end: number;
	/** 1-based line number. */
	line: number;
}

/** A footnote definition, like `[^1]: The text.`, with any indented lines that belong to it. */
export interface FootnoteDef {
	label: string;
	key: string;
	/** Offset of the start of its first line. */
	start: number;
	/** Offset just past the last character of its last line, not counting the line break. */
	end: number;
	/** Offset just past the `:` after the label. */
	markerEnd: number;
	/** Offset of the end of its first line. */
	firstLineEnd: number;
	/** 1-based line number of its first line. */
	line: number;
	/** The spaces before the `[`, kept when the definition is rewritten. */
	indent: string;
	/** Its text: the first line, then the indented lines with their indent removed, trimmed. */
	text: string;
}

export interface Footnotes {
	refs: FootnoteRef[];
	defs: FootnoteDef[];
}

// Code fence opener: matches "```js" and "  ~~~~", rejects "``x" and "text ```".
// https://regex101.com/?regex=%5E%5Cs*(%60%7B3%2C%7D%7C~%7B3%2C%7D)&testString=%60%60%60js
const FENCE = /^\s*(`{3,}|~{3,})/;
// Inline code on one line: matches "`[^1]`", rejects a lone "`".
// https://regex101.com/?regex=%60%5B%5E%60%5Cn%5D*%60&flags=g&testString=see%20%60%5B%5E1%5D%60%20now
const INLINE_CODE = /`[^`\n]*`/g;
// Obsidian comment, on one line or several: matches "%%[^1]%%", rejects a lone "%%".
// https://regex101.com/?regex=%25%25%5B%5Cs%5CS%5D*%3F%25%25&flags=g&testString=a%20%25%25%5B%5E1%5D%25%25%20b
const COMMENT = /%%[\s\S]*?%%/g;
// HTML comment: matches "<!-- [^1] -->", rejects "<!- x ->".
// https://regex101.com/?regex=%3C!--%5B%5Cs%5CS%5D*%3F--%3E&flags=g&testString=%3C!--%20%5B%5E1%5D%20--%3E
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
// Math block: matches "$$x^{[^1]}$$" across lines, rejects a lone "$$".
// https://regex101.com/?regex=%5C%24%5C%24%5B%5Cs%5CS%5D%2A%3F%5C%24%5C%24&flags=g&testString=a%20%24%24x%5E%7B%5B%5E1%5D%7D%24%24%20b
const MATH_BLOCK = /\$\$[\s\S]*?\$\$/g;
// Properties at the very top of a note: matches "---\ntitle: x\n---", rejects "text\n---\nx\n---".
// https://regex101.com/?regex=%5E---%5Cr%3F%5Cn%5B%5Cs%5CS%5D*%3F%5Cr%3F%5Cn(%3F%3A---%7C%5C.%5C.%5C.)%5B%20%5Ct%5D*(%3F%3A%5Cr%3F%5Cn%7C%24)&testString=---%0Atitle%3A%20x%0A---%0ABody
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
// Any character but a line break, for blanking text out while keeping offsets and line breaks: matches "a", rejects "\n".
// https://regex101.com/?regex=%5B%5E%5Cn%5D&flags=g&testString=ab
const NOT_NEWLINE = /[^\n]/g;

// The start of a footnote definition line, at most three spaces in: matches "[^1]: " and "  [^long-one]:", rejects
// "    [^4]:" (indented code or a line of another footnote) and "[^a b]:". Group 1 is the label.
// https://regex101.com/?regex=%5E%20%7B0%2C3%7D%5C%5B%5C%5E%28%5B%5E%5C%5D%5Cs%5D%2B%29%5C%5D%3A%5B%20%5Ct%5D%3F&flags=m&testString=%5B%5E1%5D%3A%20First%20note.%0A%20%20%5B%5Elong-one%5D%3A%20Text%0A%20%20%20%20%5B%5E4%5D%3A%20indented%20code
const DEFINITION_START = /^( {0,3})\[\^([^\]\s]+)\]:[ \t]?/;
// A footnote marker: matches "[^1]" and "[^note]", rejects "[^a b]" and the inline footnote "^[text]". Group 1 is the label.
// https://regex101.com/?regex=%5C%5B%5C%5E%28%5B%5E%5C%5D%5Cs%5D%2B%29%5C%5D&flags=g&testString=See%20this%5B%5E1%5D%20and%20%5B%5Enote%5D%2C%20not%20%5B%5Ea%20b%5D.
const MARKER = /\[\^([^\]\s]+)\]/g;
// The indent of a line that belongs to the footnote above it: matches four spaces or a tab, rejects two spaces.
// https://regex101.com/?regex=%5E%28%3F%3A%20%7B4%7D%7C%5Ct%29&flags=m&testString=%20%20%20%20more%20text%0A%20%20less
const CONTINUATION_INDENT = /^(?: {4}|\t)/;
// A line with nothing on it but spaces, or a carriage return left by Windows line breaks: matches "" and "   ", rejects "b".
// https://regex101.com/?regex=%5E%5Cs%2A%24&testString=%20%20%20
const BLANK_LINE = /^\s*$/;
// A definition-like "[^label]:" four or more spaces in. It is indented code, a line of another footnote or a footnote
// nested in a list, and is read as neither a definition nor a marker: matches "    [^4]:" and "\t[^5]:", rejects "[^6]:".
// https://regex101.com/?regex=%5E%28%3F%3A%20%7B4%7D%7C%5Ct%29%5B%20%5Ct%5D%2A%5C%5B%5C%5E%5B%5E%5C%5D%5Cs%5D%2B%5C%5D%3A&flags=gm&testString=%20%20%20%20%5B%5E4%5D%3A%20indented%0A%09%5B%5E5%5D%3A%20tab%0A%5B%5E6%5D%3A%20not%20indented
const INDENTED_DEFINITION = /^(?: {4}|\t)[ \t]*\[\^[^\]\s]+\]:/gm;

const blank = (text: string) => text.replace(NOT_NEWLINE, ' ');

/** Blank out fenced code blocks, keeping the text the same length so offsets still match. */
function blankFences(text: string): string {
	const lines = text.split('\n');
	const result = lines.reduce<{ out: string[]; fence: string | null }>(
		(state, line) => {
			const marker = FENCE.exec(line)?.[1] ?? null;
			if (state.fence === null) {
				return marker === null ? { out: [...state.out, line], fence: null } : { out: [...state.out, blank(line)], fence: marker };
			}
			const closes = marker !== null && marker[0] === state.fence[0] && marker.length >= state.fence.length;
			return { out: [...state.out, blank(line)], fence: closes ? null : state.fence };
		},
		{ out: [], fence: null },
	);
	return result.out.join('\n');
}

/** The note text with properties, code, comments and math blanked out, so footnotes inside them are not found. */
export function maskIgnored(text: string): string {
	return blankFences(text.replace(FRONTMATTER, blank)).replace(COMMENT, blank).replace(HTML_COMMENT, blank).replace(MATH_BLOCK, blank).replace(INLINE_CODE, blank);
}

/** Footnote labels match without case. */
export const labelKey = (label: string) => label.toLowerCase();

interface Line {
	/** The text of the line in the note. */
	text: string;
	/** The same line with code, comments and math blanked out. */
	masked: string;
	start: number;
	/** 0-based. */
	index: number;
}

function splitLines(text: string, masked: string): Line[] {
	const texts = text.split('\n');
	const maskedLines = masked.split('\n');
	return texts.reduce<{ lines: Line[]; offset: number }>(
		(state, line, index) => ({
			lines: [...state.lines, { text: line, masked: maskedLines[index] ?? '', start: state.offset, index }],
			offset: state.offset + line.length + 1,
		}),
		{ lines: [], offset: 0 },
	).lines;
}

/**
 * The lines after a definition that belong to it: indented lines, and blank lines between them. Stops at the first
 * line that is neither, so a following paragraph is never counted as part of the footnote.
 */
function continuationOf(lines: readonly Line[], first: number): Line[] {
	const after = lines.slice(first + 1);
	const stop = after.findIndex((line) => !CONTINUATION_INDENT.test(line.masked) && !BLANK_LINE.test(line.masked));
	const candidates = stop === -1 ? after : after.slice(0, stop);
	const lastIndented = candidates.map((line) => CONTINUATION_INDENT.test(line.masked) && !BLANK_LINE.test(line.masked)).lastIndexOf(true);
	return candidates.slice(0, lastIndented + 1);
}

/** The length of a line without the carriage return of a Windows line break. */
const contentLength = (line: string) => (line.endsWith('\r') ? line.length - 1 : line.length);

function readDefinition(lines: readonly Line[], line: Line, match: RegExpExecArray): FootnoteDef {
	const label = match[2] ?? '';
	const markerEnd = line.start + (match[1] ?? '').length + label.length + '[^]:'.length;
	const continuation = continuationOf(lines, line.index);
	const last = continuation[continuation.length - 1] ?? line;
	const body = [line.text.slice(match[0].length), ...continuation.map((next) => next.text.replace(CONTINUATION_INDENT, ''))];
	return {
		label,
		key: labelKey(label),
		start: line.start,
		end: last.start + contentLength(last.text),
		markerEnd,
		firstLineEnd: line.start + contentLength(line.text),
		line: line.index + 1,
		indent: match[1] ?? '',
		text: body.join('\n').trim(),
	};
}

/** Every footnote definition in the note, in order. */
function findDefinitions(lines: readonly Line[]): FootnoteDef[] {
	return lines.reduce<{ defs: FootnoteDef[]; insideUntil: number }>(
		(state, line) => {
			if (line.start < state.insideUntil) return state;
			const match = DEFINITION_START.exec(line.masked);
			if (match === null) return state;
			const def = readDefinition(lines, line, match);
			return { defs: [...state.defs, def], insideUntil: def.end };
		},
		{ defs: [], insideUntil: 0 },
	).defs;
}

/** Characters before a `[^` that mean it is not a footnote marker: an escape, or a second `[` as in `[[^x]]`. */
const NOT_A_MARKER_BEFORE = new Set(['\\', '[']);

/** Every footnote marker and definition in the note, skipping code, comments, math and properties. */
export function parseFootnotes(text: string): Footnotes {
	const masked = maskIgnored(text);
	const lines = splitLines(text, masked);
	const defs = findDefinitions(lines);
	// Blank out each definition's own "[^label]:" so it is not read as a marker. Markers in a definition's text count.
	const withoutDefMarkers = defs
		.reduce((current, def) => current.slice(0, def.start) + blank(current.slice(def.start, def.markerEnd)) + current.slice(def.markerEnd), masked)
		.replace(INDENTED_DEFINITION, blank);
	const refs = Array.from(withoutDefMarkers.matchAll(MARKER)).flatMap((match) => {
		const start = match.index ?? 0;
		const end = start + match[0].length;
		if (NOT_A_MARKER_BEFORE.has(text[start - 1] ?? '') || text[end] === '(') return [];
		const label = match[1] ?? '';
		const line = text.slice(0, start).split('\n').length;
		return [{ label, key: labelKey(label), start, end, line }];
	});
	return { refs, defs };
}
