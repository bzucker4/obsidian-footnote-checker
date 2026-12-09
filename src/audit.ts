/** Judging a note's footnotes. Pure functions with no Obsidian APIs. */
import { FootnoteDef, FootnoteRef, Footnotes } from './parse';

/**
 * - missing: a marker with no definition. Obsidian shows the raw `[^1]` in the text.
 * - unused: a definition no marker points to. Reading view and Publish never show its text.
 * - duplicate: two or more definitions with the same label. Only one of them is shown.
 * - empty: a definition with no text, so the footnote at the bottom is blank.
 */
export type ProblemKind = 'missing' | 'unused' | 'duplicate' | 'empty';

export interface Problem {
	kind: ProblemKind;
	/** The label, lowercase. */
	key: string;
	/** The label as first written. */
	label: string;
	/** The markers with this label. */
	refs: FootnoteRef[];
	/** The definitions with this label. */
	defs: FootnoteDef[];
}

export interface AuditOptions {
	/** List definitions no marker points to. */
	flagUnused: boolean;
	/** List definitions with no text. */
	flagEmpty: boolean;
}

function groupByKey<T extends { key: string }>(items: readonly T[]): Map<string, T[]> {
	return items.reduce((groups, item) => new Map(groups).set(item.key, [...(groups.get(item.key) ?? []), item]), new Map<string, T[]>());
}

/** What is wrong with one label's markers and definitions, or null when nothing is. */
function judge(refs: readonly FootnoteRef[], defs: readonly FootnoteDef[], options: AuditOptions): ProblemKind | null {
	if (defs.length === 0) return refs.length > 0 ? 'missing' : null;
	if (defs.length > 1) return 'duplicate';
	if (refs.length === 0) return options.flagUnused ? 'unused' : null;
	const [def] = defs;
	return options.flagEmpty && def !== undefined && def.text === '' ? 'empty' : null;
}

const firstOffset = (problem: Problem) => Math.min(...[...problem.refs, ...problem.defs].map((item) => item.start));

/** The footnote problems in one note, in the order they first appear. */
export function auditFootnotes(notes: Footnotes, options: AuditOptions): Problem[] {
	const refsByKey = groupByKey(notes.refs);
	const defsByKey = groupByKey(notes.defs);
	const keys = Array.from(new Set([...refsByKey.keys(), ...defsByKey.keys()]));
	return keys
		.flatMap((key) => {
			const refs = refsByKey.get(key) ?? [];
			const defs = defsByKey.get(key) ?? [];
			const kind = judge(refs, defs, options);
			const label = refs[0]?.label ?? defs[0]?.label ?? key;
			return kind === null ? [] : [{ kind, key, label, refs, defs }];
		})
		.sort((a, b) => firstOffset(a) - firstOffset(b));
}

/** Labels of definitions in the note that no marker points to, which a marker with no definition could use instead. */
export function unusedLabels(notes: Footnotes): string[] {
	const used = new Set(notes.refs.map((ref) => ref.key));
	const defsByKey = groupByKey(notes.defs);
	return Array.from(defsByKey.entries())
		.filter(([key, defs]) => !used.has(key) && defs.length === 1)
		.map(([, defs]) => defs[0]?.label ?? '');
}
