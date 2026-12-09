/** Finding footnote problems across notes, and saving fixes into them. */
import type { App, TFile } from 'obsidian';
import { AuditOptions, auditFootnotes, Problem, ProblemKind, unusedLabels } from './audit';
import { addDefinition, cleanBody, deleteDefinition, fillDefinition, mergeDefinitions, removeMarkers, retarget } from './fix';
import { labelKey, parseFootnotes } from './parse';

/** The text around the footnote, cut short, so the report can show it in its sentence. */
export interface Context {
	before: string;
	shown: string;
	after: string;
}

export interface DefSummary {
	/** 1-based line number. */
	line: number;
	text: string;
}

export interface Finding {
	/** Identifies the finding, for marking it as fine. */
	id: string;
	kind: ProblemKind;
	path: string;
	key: string;
	label: string;
	/** 1-based line to open: the first marker for a missing footnote, otherwise the first definition. */
	line: number;
	context: Context;
	/** How many markers use this label. */
	refCount: number;
	defs: DefSummary[];
	/** For a marker with no footnote: labels of footnotes in the same note that no marker points to. */
	alternatives: { label: string; text: string }[];
	/** What the problem looked like when it was found, so a fix is only saved if the note still looks the same. */
	signature: string;
}

export interface ScanOptions extends AuditOptions {
	/** Findings the user marked as fine, by id. */
	ignored: ReadonlySet<string>;
}

/** How much of the line to show on each side of a marker. */
const CONTEXT_CHARS = 60;
/** How much of a footnote's text to show. */
const SHOWN_CHARS = 160;

const ellipsis = '…';

export const shorten = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}${ellipsis}`);

/** One line for a footnote's text, however many lines it has. */
const oneLine = (text: string) => shorten(cleanBody(text), SHOWN_CHARS);

/** The id of a finding: the problem, the note and the label. */
export const findingId = (kind: ProblemKind, path: string, key: string) => [kind, path, key].join('\u0000');

const signatureOf = (problem: Problem) => JSON.stringify({ refs: problem.refs.length, defs: problem.defs.map((def) => def.text) });

/** The text before and after a span on its line, cut to a readable length. */
export function contextOf(text: string, start: number, end: number): Context {
	const lineStart = text.lastIndexOf('\n', start - 1) + 1;
	const nextBreak = text.indexOf('\n', end);
	const lineEnd = nextBreak === -1 ? text.length : nextBreak;
	const beforeAll = text.slice(lineStart, start).trimStart();
	const afterAll = text.slice(end, lineEnd).trimEnd();
	const before = beforeAll.length > CONTEXT_CHARS ? `${ellipsis}${beforeAll.slice(-CONTEXT_CHARS)}` : beforeAll;
	const after = afterAll.length > CONTEXT_CHARS ? `${afterAll.slice(0, CONTEXT_CHARS)}${ellipsis}` : afterAll;
	return { before, shown: text.slice(start, end), after };
}

/** The footnote problems in one note's text, without the ones marked as fine. */
export function problemsIn(text: string, path: string, options: ScanOptions): Finding[] {
	const notes = parseFootnotes(text);
	const spare = unusedLabels(notes).map((label) => ({
		label,
		text: oneLine(notes.defs.find((def) => def.key === labelKey(label))?.text ?? ''),
	}));
	return auditFootnotes(notes, options).flatMap((problem) => {
		const id = findingId(problem.kind, path, problem.key);
		if (options.ignored.has(id)) return [];
		const ref = problem.refs[0];
		const def = problem.defs[0];
		const atMarker = problem.kind === 'missing' && ref !== undefined;
		const context = atMarker
			? contextOf(text, ref.start, ref.end)
			: { before: '', shown: `[^${def?.label ?? problem.label}]:`, after: def === undefined ? '' : ` ${oneLine(def.text)}` };
		return [
			{
				id,
				kind: problem.kind,
				path,
				key: problem.key,
				label: problem.label,
				line: (atMarker ? ref?.line : def?.line) ?? 1,
				context,
				refCount: problem.refs.length,
				defs: problem.defs.map((item) => ({ line: item.line, text: oneLine(item.text) })),
				alternatives: problem.kind === 'missing' ? spare : [],
				signature: signatureOf(problem),
			},
		];
	});
}

/** Every footnote problem in the files, note by note. */
export async function collectFindings(app: App, files: readonly TFile[], options: ScanOptions): Promise<Finding[]> {
	const perFile = await Promise.all(files.map(async (file) => problemsIn(await app.vault.cachedRead(file), file.path, options)));
	return perFile.flat().sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
}

/**
 * - add: write a footnote for a marker that has none.
 * - retarget: point the markers at a footnote in the note that no marker uses.
 * - remove-markers: take the markers out of the text.
 * - delete: remove a footnote no marker points to.
 * - merge: turn footnotes that share a label into one.
 * - fill: give an empty footnote its text.
 */
export type FixAction =
	| { type: 'add'; body: string }
	| { type: 'retarget'; toLabel: string }
	| { type: 'remove-markers' }
	| { type: 'delete' }
	| { type: 'merge' }
	| { type: 'fill'; body: string };

/** fixed: saved. changed: the note changed since the check, so nothing was saved. gone: the note no longer exists. */
export type FixOutcome = 'fixed' | 'changed' | 'gone';

const everything: AuditOptions = { flagUnused: true, flagEmpty: true };

/** The new text of the note, or null when the problem is no longer there as it was found. */
function fixedText(text: string, finding: Pick<Finding, 'kind' | 'key' | 'signature'>, action: FixAction): string | null {
	const notes = parseFootnotes(text);
	const problem = auditFootnotes(notes, everything).find((item) => item.kind === finding.kind && item.key === finding.key);
	if (problem === undefined || signatureOf(problem) !== finding.signature) return null;
	const [def] = problem.defs;
	switch (action.type) {
		case 'add':
			return cleanBody(action.body) === '' ? null : addDefinition(text, notes, problem.label, action.body);
		case 'retarget':
			return unusedLabels(notes).some((label) => labelKey(label) === labelKey(action.toLabel)) ? retarget(text, notes, problem.key, action.toLabel) : null;
		case 'remove-markers':
			return removeMarkers(text, notes, problem.key);
		case 'delete':
			return problem.kind === 'unused' && def !== undefined ? deleteDefinition(text, def) : null;
		case 'merge':
			return problem.kind === 'duplicate' ? mergeDefinitions(text, problem.defs) : null;
		case 'fill':
			return def !== undefined && cleanBody(action.body) !== '' ? fillDefinition(text, def, action.body) : null;
	}
}

/** Read the note again, check the problem is still as it was found, and save the fix. */
export async function applyFix(app: App, finding: Pick<Finding, 'path' | 'kind' | 'key' | 'signature'>, action: FixAction): Promise<FixOutcome> {
	const file = app.vault.getFileByPath(finding.path);
	if (file === null) return 'gone';
	const result = { outcome: 'changed' as FixOutcome };
	await app.vault.process(file, (text) => {
		const next = fixedText(text, finding, action);
		result.outcome = next === null ? 'changed' : 'fixed';
		return next ?? text;
	});
	return result.outcome;
}
