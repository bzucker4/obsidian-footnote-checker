/** Rewriting a note's text to fix a footnote problem. Pure functions with no Obsidian APIs. */
import { FootnoteDef, Footnotes } from './parse';

// Runs of whitespace, line breaks included: matches "  " and "\n", rejects "a".
// https://regex101.com/?regex=%5Cs%2B&flags=g&testString=a%20%20b%0Ac
const WHITESPACE = /\s+/g;
// A character that may follow a marker when the space before it is removed too: matches ".", ")" and " ", rejects "a".
// https://regex101.com/?regex=%5B%5Cs.%2C%3B%3A%21%3F%29%5C%5D%5D&flags=g&testString=end.%20%28x%29%20a
const AFTER_MARKER = /[\s.,;:!?)\]]/;

/** Footnote text typed into the report, on one line, with no spaces at either end. */
export const cleanBody = (body: string) => body.replace(WHITESPACE, ' ').trim();


interface Edit {
	start: number;
	end: number;
	insert: string;
}

/** Apply edits that do not overlap, from the end of the text so earlier offsets stay valid. */
const applyEdits = (text: string, edits: readonly Edit[]) =>
	[...edits].sort((a, b) => b.start - a.start).reduce((current, edit) => current.slice(0, edit.start) + edit.insert + current.slice(edit.end), text);

/** The text of a definition as written in a note: the first line, then any further lines indented by four spaces. */
function definitionText(indent: string, label: string, bodies: readonly string[]): string {
	const [first = '', ...rest] = bodies;
	const indentLines = (body: string) =>
		body
			.split('\n')
			.map((line) => (line.trim() === '' ? '' : `    ${line}`))
			.join('\n');
	const [firstLine = '', ...firstMore] = first.split('\n');
	const head = `${indent}[^${label}]:${firstLine === '' ? '' : ` ${firstLine}`}`;
	const more = firstMore.length === 0 ? '' : `\n${indentLines(firstMore.join('\n'))}`;
	const paragraphs = rest.map((body) => `\n\n${indentLines(body)}`).join('');
	return `${head}${more}${paragraphs}`;
}

/**
 * Add a definition for a marker that has none. It goes right after the last definition in the note, or at the end
 * of the note after a blank line when the note has none.
 */
export function addDefinition(text: string, notes: Footnotes, label: string, body: string): string {
	const line = definitionText('', label, [cleanBody(body)]);
	const last = notes.defs[notes.defs.length - 1];
	if (last !== undefined) return applyEdits(text, [{ start: last.end, end: last.end, insert: `\n${line}` }]);
	if (text.trim() === '') return `${line}\n`;
	const gap = text.endsWith('\n\n') ? '' : text.endsWith('\n') ? '\n' : '\n\n';
	return `${text}${gap}${line}\n`;
}

/** Point every marker with this label at another label, such as a definition no marker points to yet. */
export function retarget(text: string, notes: Footnotes, key: string, toLabel: string): string {
	const edits = notes.refs.filter((ref) => ref.key === key).map((ref) => ({ start: ref.start, end: ref.end, insert: `[^${toLabel}]` }));
	return applyEdits(text, edits);
}

/** Remove every marker with this label, with the space before it when the marker ends a word or sentence. */
export function removeMarkers(text: string, notes: Footnotes, key: string): string {
	const edits = notes.refs
		.filter((ref) => ref.key === key)
		.map((ref) => {
			const next = text[ref.end];
			const eatSpace = text[ref.start - 1] === ' ' && (next === undefined || AFTER_MARKER.test(next));
			return { start: eatSpace ? ref.start - 1 : ref.start, end: ref.end, insert: '' };
		});
	return applyEdits(text, edits);
}

/** The edit that removes a definition's lines, and one blank line around it when two would be left. */
function deletion(text: string, def: FootnoteDef): Edit {
	const lineBreak = text.indexOf('\n', def.end);
	const lastLine = lineBreak === -1;
	const start = lastLine && def.start > 0 ? def.start - 1 : def.start;
	const end = lastLine ? text.length : lineBreak + 1;
	const before = text.slice(0, start);
	const after = text.slice(end);
	const doubleGap = before.endsWith('\n\n') && after.startsWith('\n');
	return { start, end: doubleGap ? end + 1 : end, insert: '' };
}

/** Remove a definition and the indented lines that belong to it. */
export const deleteDefinition = (text: string, def: FootnoteDef) => applyEdits(text, [deletion(text, def)]);

/** Give a definition with no text the given text. */
export const fillDefinition = (text: string, def: FootnoteDef, body: string) =>
	applyEdits(text, [{ start: def.markerEnd, end: def.firstLineEnd, insert: ` ${cleanBody(body)}` }]);

const sameText = (a: string, b: string) => cleanBody(a).toLowerCase() === cleanBody(b).toLowerCase();

/**
 * Turn several definitions with the same label into one. The first keeps its place. Text that the later ones add is
 * kept as extra paragraphs of the first, and copies with the same text are dropped.
 */
export function mergeDefinitions(text: string, defs: readonly FootnoteDef[]): string {
	const [first, ...later] = defs;
	if (first === undefined) return text;
	const bodies = defs
		.map((def) => def.text)
		.filter((body) => body !== '')
		.reduce<string[]>((kept, body) => (kept.some((seen) => sameText(seen, body)) ? kept : [...kept, body]), []);
	const firstBodies = first.text === '' ? [] : [first.text];
	const unchanged = bodies.length === firstBodies.length;
	// Later copies go first, from the last one up, so each removal is worked out on the text as it then is and the
	// first definition's offsets stay valid.
	const trimmed = [...later].sort((a, b) => b.start - a.start).reduce((current, def) => deleteDefinition(current, def), text);
	return unchanged ? trimmed : applyEdits(trimmed, [{ start: first.start, end: first.end, insert: definitionText(first.indent, first.label, bodies) }]);
}
